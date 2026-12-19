//! Nova for the widget sandbox worker (src/host/nova.ts): one engine per wasm
//! instance, with the worker as its host.
//!
//! Bytes cross in buffers this module owns: the worker asks for one
//! (`input`, `host_return`), writes into it, then makes the call; what comes
//! back is read from `output` (`output_ptr`, `output_len`, `output_number`).
//! The worker answers host calls through the `nova` imports; `host_call` is a
//! `WebAssembly.Suspending` there, so a layout query waits for the page's
//! answer while the script stays synchronous.
//!
//! wasm32-unknown-unknown has no clock, OS randomness or time zone: the host
//! hooks take them from the worker. A panic aborts (a trap): the worker then
//! never calls this instance again.

use std::{cell::RefCell, rc::Rc};

use nova_embed::{
    ArgumentMode, CompiledScript, Completion, Engine, EngineOptions, Error, Host, HostArg, HostReturn,
};
use nova_meter::{Account, Metered};

#[global_allocator]
static METERED: Metered = Metered;

#[link(wasm_import_module = "nova")]
unsafe extern "C" {
    /// A script called host function `id`; its arguments are encoded in
    /// `[ptr, ptr + len)` (see `encode_args`). Returns a `RETURN_*` tag; the
    /// worker fills `host_return` / `host_return_number` first.
    safe fn host_call(id: u32, ptr: *const u8, len: usize) -> u32;
    safe fn should_interrupt() -> u32;
    safe fn now_ms() -> f64;
    safe fn random_u32() -> u32;
    /// Seconds east of UTC at `epoch_seconds`.
    safe fn time_zone_offset(epoch_seconds: f64) -> i32;
}

const ARG_OTHER: u8 = 0;
const ARG_STRING: u8 = 1;
const ARG_NUMBER: u8 = 2;

// 0: undefined
const RETURN_NULL: u32 = 1;
const RETURN_STRING: u32 = 2;
const RETURN_NUMBER: u32 = 3;
const RETURN_ARRAY_BUFFER: u32 = 4;
const RETURN_RANGE_ERROR: u32 = 5;

const STATUS_UNDEFINED: i32 = 0;
const STATUS_STRING: i32 = 1;
const STATUS_NUMBER: i32 = 2;
const STATUS_EXCEPTION: i32 = -1;
const STATUS_NOT_A_FUNCTION: i32 = -2;
const STATUS_INTERRUPTED: i32 = -3;
const STATUS_OUT_OF_MEMORY: i32 = -4;
const STATUS_DEAD: i32 = -5;
const STATUS_INVALID: i32 = -6;

thread_local! {
    static ENGINE: RefCell<Option<Engine>> = const { RefCell::new(None) };
    static ACCOUNT: Rc<Account> = Rc::new(Account::new());
    static INPUT: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static OUTPUT: RefCell<(Vec<u8>, f64)> = const { RefCell::new((Vec::new(), 0.0)) };
    static RETURN: RefCell<(Vec<u8>, f64)> = const { RefCell::new((Vec::new(), 0.0)) };
}

struct WorkerHost {
    account: Rc<Account>,
}

/// Each argument as a tag byte, then a string's u32 length (LE) and bytes,
/// or a number's f64 (LE).
fn encode_args(args: &[HostArg]) -> Vec<u8> {
    let mut out = Vec::new();
    for arg in args {
        match arg {
            HostArg::String(bytes) => {
                out.push(ARG_STRING);
                out.extend_from_slice(&(bytes.len() as u32).to_le_bytes());
                out.extend_from_slice(bytes);
            }
            HostArg::Number(n) => {
                out.push(ARG_NUMBER);
                out.extend_from_slice(&n.to_le_bytes());
            }
            HostArg::Other | HostArg::Bytes { .. } => out.push(ARG_OTHER),
        }
    }
    out
}

impl Host for WorkerHost {
    fn call(&self, id: u32, args: Vec<HostArg>) -> HostReturn {
        let encoded = encode_args(&args);
        let tag = host_call(id, encoded.as_ptr(), encoded.len());
        drop(encoded);
        let (bytes, number) = RETURN.with(|r| core::mem::take(&mut *r.borrow_mut()));
        match tag {
            RETURN_NULL => HostReturn::Null,
            RETURN_STRING => HostReturn::StringBytes(bytes),
            RETURN_NUMBER => HostReturn::Number(number),
            RETURN_ARRAY_BUFFER => HostReturn::ArrayBuffer(bytes),
            RETURN_RANGE_ERROR => HostReturn::RangeError(String::from_utf8_lossy(&bytes).into_owned()),
            _ => HostReturn::Undefined,
        }
    }

    fn should_interrupt(&self) -> bool {
        should_interrupt() != 0
    }

    fn local_time_zone_offset(&self, epoch_seconds: i64) -> i32 {
        time_zone_offset(epoch_seconds as f64)
    }

    fn current_time_ms(&self) -> i64 {
        now_ms() as i64
    }

    fn math_random_seed(&self) -> (u64, u64) {
        let word = || u64::from(random_u32()) << 32 | u64::from(random_u32());
        (word(), word())
    }

    fn allocated_bytes(&self) -> Option<usize> {
        self.account.bytes()
    }

    fn for_the_process(&self, work: &mut dyn FnMut()) {
        let _process = Account::uncounted().enter();
        work();
    }
}

fn set_output(bytes: Vec<u8>, number: f64) {
    OUTPUT.with(|o| *o.borrow_mut() = (bytes, number));
}

fn status(result: Result<Completion, Error>) -> i32 {
    match result {
        Ok(Completion::Undefined) => STATUS_UNDEFINED,
        Ok(Completion::String(bytes)) => {
            set_output(bytes, 0.0);
            STATUS_STRING
        }
        Ok(Completion::Number(n)) => {
            set_output(Vec::new(), n);
            STATUS_NUMBER
        }
        Err(error) => {
            let code = match &error {
                Error::Exception(_) => STATUS_EXCEPTION,
                Error::NotAFunction(_) => STATUS_NOT_A_FUNCTION,
                Error::Interrupted => STATUS_INTERRUPTED,
                Error::OutOfMemory => STATUS_OUT_OF_MEMORY,
                Error::Dead(_) => STATUS_DEAD,
                Error::Invalid(_) => STATUS_INVALID,
            };
            set_output(error.to_string().into_bytes(), 0.0);
            code
        }
    }
}

/// Runs `work` on the engine with its account entered; `STATUS_DEAD` before
/// `create`.
fn with_engine(work: impl FnOnce(&mut Engine) -> Result<Completion, Error>) -> i32 {
    let account = ACCOUNT.with(Rc::clone);
    let _entered = account.enter();
    let result = ENGINE.with(|engine| match engine.borrow_mut().as_mut() {
        Some(engine) => work(engine),
        None => Err(Error::Dead("no engine".to_owned())),
    });
    status(result)
}

fn take_input() -> Vec<u8> {
    INPUT.with(|i| core::mem::take(&mut *i.borrow_mut()))
}

/// A buffer of `len` bytes for the next call's input.
#[unsafe(no_mangle)]
pub extern "C" fn input(len: usize) -> *mut u8 {
    INPUT.with(|i| {
        let mut i = i.borrow_mut();
        *i = vec![0; len];
        i.as_mut_ptr()
    })
}

/// A buffer of `len` bytes for the running host call's string, ArrayBuffer
/// or RangeError message.
#[unsafe(no_mangle)]
pub extern "C" fn host_return(len: usize) -> *mut u8 {
    RETURN.with(|r| {
        let mut r = r.borrow_mut();
        r.0 = vec![0; len];
        r.0.as_mut_ptr()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn host_return_number(n: f64) {
    RETURN.with(|r| r.borrow_mut().1 = n);
}

#[unsafe(no_mangle)]
pub extern "C" fn output_ptr() -> *const u8 {
    OUTPUT.with(|o| o.borrow().0.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn output_len() -> usize {
    OUTPUT.with(|o| o.borrow().0.len())
}

#[unsafe(no_mangle)]
pub extern "C" fn output_number() -> f64 {
    OUTPUT.with(|o| o.borrow().1)
}

/// Creates the engine and registers `__host` (id 0, two arguments) and
/// `__hostBinary` (id 1).
#[unsafe(no_mangle)]
pub extern "C" fn create(memory_limit: usize, stack_limit: usize) -> i32 {
    let account = ACCOUNT.with(Rc::clone);
    let _entered = account.enter();
    let host = Box::new(WorkerHost { account: account.clone() });
    let result = Engine::new(EngineOptions { memory_limit, stack_limit }, host).and_then(|mut engine| {
        // Going over the limit anywhere ends the script, as QuickJS's capped Memory did.
        engine.set_out_of_memory_fatal(true)?;
        engine.register_function("__host", 0, 2, ArgumentMode::Values)?;
        engine.register_function("__hostBinary", 1, 0, ArgumentMode::Values)?;
        Ok(engine)
    });
    match result {
        Ok(engine) => {
            ENGINE.with(|e| *e.borrow_mut() = Some(engine));
            STATUS_UNDEFINED
        }
        Err(error) => status(Err(error)),
    }
}

/// Evaluates the input as a script (or a module) and returns its completion.
#[unsafe(no_mangle)]
pub extern "C" fn evaluate(as_module: u32) -> i32 {
    let source = take_input();
    let source = String::from_utf8_lossy(&source);
    with_engine(|engine| engine.evaluate(&source, as_module != 0))
}

/// Evaluates the input, our own bundle, as a script compiled off the engine's
/// account: the native clients compile it once per process, so the memory
/// limit is the widget's alone there too.
#[unsafe(no_mangle)]
pub extern "C" fn evaluate_bundle() -> i32 {
    let source = take_input();
    let source = String::from_utf8_lossy(&source);
    match CompiledScript::compile(&source) {
        Ok(script) => with_engine(|engine| engine.evaluate_compiled(&script)),
        // Code that cannot be shared: evaluated from source, as the native clients do
        Err(Error::Invalid(_)) => with_engine(|engine| engine.evaluate(&source, false)),
        Err(error) => status(Err(error)),
    }
}

/// Keeps the global function named by the input for `call`.
#[unsafe(no_mangle)]
pub extern "C" fn capture() -> i32 {
    let name = take_input();
    let name = String::from_utf8_lossy(&name);
    with_engine(|engine| {
        engine
            .capture_global_function(&name)
            .map(|found| Completion::Number(f64::from(u8::from(found))))
    })
}

/// Calls the captured function named by the input's first `name_len` bytes
/// with two string arguments: the next `first_len` bytes and the rest.
#[unsafe(no_mangle)]
pub extern "C" fn call(name_len: usize, first_len: usize) -> i32 {
    let input = take_input();
    let Some((name, args)) = input.split_at_checked(name_len) else {
        return status(Err(Error::Invalid("bad call".to_owned())));
    };
    let Some((first, second)) = args.split_at_checked(first_len) else {
        return status(Err(Error::Invalid("bad call".to_owned())));
    };
    let name = String::from_utf8_lossy(name);
    with_engine(|engine| engine.call_with_bytes(&name, &[first, second]))
}

/// Runs one promise job: 1 when one ran, 0 when none was queued.
#[unsafe(no_mangle)]
pub extern "C" fn run_job() -> i32 {
    with_engine(|engine| {
        engine
            .run_pending_job()
            .map(|ran| Completion::Number(f64::from(u8::from(ran))))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn has_pending_job() -> u32 {
    ENGINE.with(|e| e.borrow().as_ref().is_some_and(Engine::has_pending_job).into())
}

#[unsafe(no_mangle)]
pub extern "C" fn memory_used() -> f64 {
    ENGINE.with(|e| e.borrow_mut().as_mut().map_or(0, Engine::memory_used) as f64)
}

#[unsafe(no_mangle)]
pub extern "C" fn set_memory_limit(bytes: usize) -> i32 {
    with_engine(|engine| engine.set_memory_limit(bytes).map(|()| Completion::Undefined))
}

import { validateFiles } from '../../../../util/files';

export default async function getFilesFromDataTransferItems(dataTransferItems: DataTransferItemList) {
  const files: File[] = [];

  function traverseFileTreePromise(entry: FileSystemEntry | File, item: DataTransferItem) {
    if (!(entry instanceof File) && entry.isDirectory) {
      return readDirectory(entry as FileSystemDirectoryEntry, item);
    }

    return new Promise<void>((resolve) => {
      if (entry instanceof File) {
        files.push(entry);
        resolve();
      } else if (entry.isFile) {
        const itemFile = item.getAsFile();
        (entry as FileSystemFileEntry).file((file) => {
          files.push(file);
          resolve();
        }, () => {
          // iOS Safari throws an error "NotFoundError: Path does not exist" for files from the clipboard
          // https://stackoverflow.com/a/50059309
          if (itemFile) {
            files.push(itemFile);
          }
          resolve();
        });
      } else {
        resolve();
      }
    });
  }

  async function readDirectory(directory: FileSystemDirectoryEntry, item: DataTransferItem) {
    const reader = directory.createReader();
    // A directory reader can return several batches before it returns an empty one
    while (true) {
      const entries = await new Promise<FileSystemEntry[]>((resolve, reject) => {
        reader.readEntries(resolve, reject);
      });
      if (!entries.length) return;

      await Promise.all(entries.map((entry) => traverseFileTreePromise(entry, item)));
    }
  }

  const entriesPromises = [];
  for (let i = 0; i < dataTransferItems.length; i++) {
    const item = dataTransferItems[i];
    if (item.kind === 'file') {
      const entry = item.webkitGetAsEntry() || item.getAsFile();
      if (entry) {
        entriesPromises.push(traverseFileTreePromise(entry, item));
      }
    }
  }

  await Promise.all(entriesPromises);

  return validateFiles(files);
}

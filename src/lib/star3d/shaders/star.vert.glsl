uniform mat4 u_projectedWorld;

attribute vec3 a_position;
attribute vec3 a_normal;
attribute vec2 a_uv;

varying vec3 v_position;
varying vec3 v_normal;
varying vec2 v_uv;

void main() {
  v_position = a_position;
  v_normal = a_normal;
  v_uv = a_uv;
  gl_Position = u_projectedWorld * vec4(a_position, 1.0);
}

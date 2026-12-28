precision highp float;

uniform mat4 u_world;
uniform sampler2D u_mask;
uniform sampler2D u_flecks;
uniform float u_flecksOffset;
uniform float u_shine;
uniform vec3 u_gradientStart;
uniform vec3 u_gradientEnd;
uniform vec3 u_background;
uniform float u_sideLight;
uniform float u_restLight;
uniform float u_turnLight;

varying vec3 v_normal;
varying vec2 v_uv;

const vec3 WHITE = vec3(1.0);
const vec3 VIEW = vec3(0.0, 0.0, 1.0);
const vec3 TOP_LEFT_LIGHT = vec3(-400.0, 400.0, 400.0);
const vec3 BOTTOM_RIGHT_LIGHT = vec3(100.0, -200.0, 400.0);
const vec3 REST_LIGHT = vec3(-0.265, 0.265, 0.927);
const vec3 LEFT_TURN_LIGHT = vec3(-0.77, 0.17, 0.62);
const vec3 RIGHT_TURN_LIGHT = vec3(0.77, 0.17, 0.62);
const vec3 GLINT_COLOR = vec3(0.749, 0.871, 1.0);
const float FRONT_LIGHT = 0.3;
const float FLECKS_LIGHT = 0.2;
const float SHINE_WIDTH = 0.144;

float getLight(vec3 normal, vec3 direction, float power) {
  return pow(max(dot(normal, normalize(direction)), 0.0), power);
}

void main() {
  vec3 normal = normalize((u_world * vec4(v_normal, 0.0)).xyz);
  vec2 flecksUv = (v_uv + vec2(-u_flecksOffset, u_flecksOffset)) * 2.0;
  vec3 flecksNormal = normalize(normal + normalize(texture2D(u_flecks, flecksUv).xyz * 2.0 - 1.0));

  vec3 color = mix(u_gradientStart, u_gradientEnd, distance(v_uv, vec2(1.0, 0.0)));

  float maskLight = getLight(normal, VIEW + TOP_LEFT_LIGHT, 128.0) * u_sideLight
    + getLight(normal, VIEW, 20.0) * FRONT_LIGHT;
  color += texture2D(u_mask, v_uv).rgb * maskLight;

  float flecksLight = getLight(flecksNormal, VIEW + BOTTOM_RIGHT_LIGHT, 128.0)
    + getLight(flecksNormal, VIEW + TOP_LEFT_LIGHT, 128.0);
  color += flecksLight * FLECKS_LIGHT;

  color = mix(u_background, color, max(normal.z, 0.0));

  float shineDistance = (v_uv.x + v_uv.y - u_shine) / SHINE_WIDTH;
  color = mix(color, WHITE, 0.5 * exp(-shineDistance * shineDistance));

  color = mix(color, WHITE, u_restLight * getLight(normal, REST_LIGHT, 16.0));

  float turned = 1.0 - smoothstep(0.94, 0.985, abs(u_world[2].z));
  float turnLight = u_turnLight * turned
    * (getLight(normal, LEFT_TURN_LIGHT, 14.0) + getLight(normal, RIGHT_TURN_LIGHT, 14.0));
  // The turn lights the edges in full and the faces by a third, so the faces keep their gradient
  float faceShare = smoothstep(0.8, 0.95, abs(v_normal.z));
  vec3 glint = mix(GLINT_COLOR, WHITE, 0.7 * clamp(turnLight - 1.0, 0.0, 1.0));
  color = mix(color, glint, clamp(turnLight, 0.0, 1.0) * (1.0 - 0.7 * faceShare));

  gl_FragColor = vec4(color, 1.0);
}

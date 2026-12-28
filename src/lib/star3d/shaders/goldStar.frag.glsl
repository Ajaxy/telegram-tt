precision highp float;

uniform mat4 u_world;
uniform sampler2D u_mask;
uniform sampler2D u_flecks;
uniform float u_flecksOffset;
uniform float u_shine;
uniform vec3 u_gradientStart;
uniform vec3 u_gradientEnd;

varying vec3 v_position;
varying vec3 v_normal;
varying vec2 v_uv;

const vec3 WHITE = vec3(1.0);
const vec3 DIFFUSE_LIGHT = vec3(-3.0, -3.0, 20.0);
const vec3 FLECKS_LIGHT = vec3(1.2, -0.2, 0.5);
const float FLECKS_SPEED = 0.7;
const float SHINE_WIDTH = 0.144;

float getReflection(vec3 position, vec3 normal, vec3 light, float power) {
  vec3 reflected = reflect(-normalize(light - position), normal);
  float cosine = max(dot(normalize(-position), reflected), 0.0);
  return clamp(power * cosine * cosine, 0.0, 1.0);
}

void main() {
  vec3 position = v_position / 100.0 + 0.5;
  vec3 normal = normalize((u_world * vec4(v_normal, 0.0)).xyz);
  float mask = texture2D(u_mask, v_uv).g * clamp(v_normal.z, 0.0, 1.0);

  float gradientProgress = clamp(distance(position.xy, vec2(1.0)) - 0.05 * mask, 0.0, 1.0);
  vec3 color = mix(u_gradientStart, u_gradientEnd, gradientProgress);
  color *= 0.8 + 0.3 * max(dot(normal, normalize(DIFFUSE_LIGHT - position)), 0.0);

  float light = mask * getReflection(position, normal, vec3(-1.0, 0.7, 0.2), 2.0) / 6.0
    + mask * getReflection(position, normal, vec3(8.0, 0.7, 0.5), 2.0) / 6.0
    + getReflection(position, normal, vec3(-3.0, -3.0, 0.5), 2.0) / 4.0
    + getReflection(position, normal, vec3(4.0, 3.0, 2.5), 1.5) / 6.0
    + getReflection(position, normal, vec3(-33.0, 0.5, 30.0), 2.0) / 12.0;
  float edgeLight = getReflection(position, normal, vec3(10.0, 0.5, 3.3), 2.0)
    + getReflection(position, normal, vec3(-10.0, 0.5, 3.7), 2.0)
    + getReflection(position, normal, vec3(0.5, 12.0, 1.5), 2.0);
  light = min(min(light, 0.7) + mix(0.8, 1.0, mask) * edgeLight / 8.0, 0.9);

  vec3 lightColor = mix(1.8, 2.0, mask) * u_gradientStart;
  color = mix(color, lightColor, light);

  vec2 flecksUv = (v_uv + FLECKS_SPEED * vec2(-u_flecksOffset, u_flecksOffset)) * 2.0;
  float flecks = normalize(1.0 - texture2D(u_flecks, flecksUv).xyz).z;
  float flecksLight = getReflection(position, normal, FLECKS_LIGHT, 2.0) * abs(v_normal.z) * flecks;
  color = mix(color, lightColor, clamp(flecksLight, 0.2, 0.3) - 0.2);

  float shineDistance = (v_uv.x + v_uv.y - u_shine) / SHINE_WIDTH;
  color = mix(color, WHITE, 0.5 * exp(-shineDistance * shineDistance));

  gl_FragColor = vec4(color, 1.0);
}

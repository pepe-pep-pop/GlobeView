uniform sampler2D colorTexture;
uniform float intensity;

in vec2 v_textureCoordinates;

// Simple hash-based noise
float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main() {
  vec4 color = texture(colorTexture, v_textureCoordinates);

  // Luminance (perceptual weights)
  float lum = dot(color.rgb, vec3(0.299, 0.587, 0.114));

  // Boost brightness slightly to simulate light amplification
  lum = pow(lum, 0.7) * 1.3;
  lum = clamp(lum, 0.0, 1.0);

  // Green phosphor tint
  vec3 nvgColor = vec3(0.05, lum, 0.05);

  // Film grain noise
  float noise = hash(v_textureCoordinates * 800.0 + fract(intensity * 123.456)) * 0.12;
  nvgColor += vec3(noise * 0.3, noise, noise * 0.3);

  // Vignette (darken edges)
  vec2 uv = v_textureCoordinates * 2.0 - 1.0;
  float vignette = 1.0 - dot(uv, uv) * 0.4;
  nvgColor *= vignette;

  // Blend based on intensity
  vec3 result = mix(color.rgb, nvgColor, intensity);
  out_FragColor = vec4(result, 1.0);
}

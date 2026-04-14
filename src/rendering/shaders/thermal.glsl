uniform sampler2D colorTexture;
uniform float intensity;

in vec2 v_textureCoordinates;

// FLIR-style thermal palette: black → blue → magenta → red → yellow → white
vec3 thermalPalette(float t) {
  // 5-stop gradient
  if (t < 0.2) {
    return mix(vec3(0.0), vec3(0.0, 0.0, 0.5), t / 0.2);
  } else if (t < 0.4) {
    return mix(vec3(0.0, 0.0, 0.5), vec3(0.7, 0.0, 0.7), (t - 0.2) / 0.2);
  } else if (t < 0.6) {
    return mix(vec3(0.7, 0.0, 0.7), vec3(1.0, 0.1, 0.0), (t - 0.4) / 0.2);
  } else if (t < 0.8) {
    return mix(vec3(1.0, 0.1, 0.0), vec3(1.0, 0.9, 0.0), (t - 0.6) / 0.2);
  } else {
    return mix(vec3(1.0, 0.9, 0.0), vec3(1.0, 1.0, 1.0), (t - 0.8) / 0.2);
  }
}

void main() {
  vec4 color = texture(colorTexture, v_textureCoordinates);

  // Luminance as "heat" value
  float lum = dot(color.rgb, vec3(0.299, 0.587, 0.114));

  // Apply slight contrast boost
  lum = clamp(pow(lum, 0.8) * 1.1, 0.0, 1.0);

  vec3 thermal = thermalPalette(lum);

  vec3 result = mix(color.rgb, thermal, intensity);
  out_FragColor = vec4(result, 1.0);
}

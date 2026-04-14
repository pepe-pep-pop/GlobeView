uniform sampler2D colorTexture;
uniform float intensity;
uniform float time;

in vec2 v_textureCoordinates;

void main() {
  // Barrel distortion (CRT curvature)
  vec2 uv = v_textureCoordinates * 2.0 - 1.0;
  float barrel = 0.03 * intensity;
  float r2 = dot(uv, uv);
  vec2 distorted = v_textureCoordinates + (v_textureCoordinates - 0.5) * r2 * barrel;

  // Clamp to valid range
  distorted = clamp(distorted, 0.0, 1.0);

  vec4 color = texture(colorTexture, distorted);

  // Scanlines — horizontal dark bars
  float scanline = sin(distorted.y * 800.0) * 0.5 + 0.5;
  scanline = pow(scanline, 1.5);
  float scanlineMask = 1.0 - (1.0 - scanline) * 0.25 * intensity;

  // Subtle flicker
  float flicker = 1.0 - sin(time * 8.0) * 0.015 * intensity;

  // Slight color fringing (chromatic aberration)
  float aberration = 0.001 * intensity;
  float r = texture(colorTexture, distorted + vec2(aberration, 0.0)).r;
  float g = color.g;
  float b = texture(colorTexture, distorted - vec2(aberration, 0.0)).b;

  vec3 result = vec3(r, g, b) * scanlineMask * flicker;

  // Darken corners (CRT vignette)
  float vignette = 1.0 - r2 * 0.3 * intensity;
  result *= vignette;

  out_FragColor = vec4(result, 1.0);
}

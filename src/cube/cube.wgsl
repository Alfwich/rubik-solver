struct View {
  rotation: vec4f,
  scale: vec2f,
  layerCosSin: vec2f,
  layerAxis: vec3f,
  cameraDistance: f32,
  layerDepth: f32,
  highlightCorner: vec3f,
}

struct VertexOutput {
  @builtin(position) clip: vec4f,
  @location(0) normal: vec3f,
  @location(1) color: vec4f,
  @location(2) position: vec3f,
  @location(3) @interpolate(flat) highlighted: f32,
}

@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<uniform> materials: array<vec4f, 56>;

fn rotate(vector: vec3f) -> vec3f {
  let axis = view.rotation.xyz;
  return vector + 2.0 * cross(axis, cross(axis, vector) + view.rotation.w * vector);
}

fn rotateLayer(vector: vec3f) -> vec3f {
  let axis = view.layerAxis;
  let cosine = view.layerCosSin.x;
  let sine = view.layerCosSin.y;
  return vector * cosine + cross(axis, vector) * sine + axis * dot(axis, vector) * (1.0 - cosine);
}

@vertex fn vertexMain(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) material: f32,
  @location(3) cubieCenter: vec3f,
) -> VertexOutput {
  var localPosition = position;
  var localNormal = normal;
  if dot(view.layerAxis, view.layerAxis) > 0.5 && dot(cubieCenter, cubieCenter) > 0.5
    && abs(dot(cubieCenter, view.layerAxis) - view.layerDepth) < 0.5 {
    localPosition = rotateLayer(position);
    localNormal = rotateLayer(normal);
  }
  let rotated = rotate(localPosition);
  let depth = view.cameraDistance - rotated.z;
  // Map distances of 1–24 units to WebGPU’s 0–1 depth range.
  let clip = vec4f(rotated.xy * view.scale, (depth - 1.0) * (24.0 / 23.0), depth);
  let matchesCorner = dot(view.highlightCorner, view.highlightCorner) > 0.5
    && distance(cubieCenter, view.highlightCorner) < 0.5;
  return VertexOutput(clip, rotate(localNormal), materials[u32(material)], rotated, select(0.0, 1.0, matchesCorner));
}

@fragment fn fragmentMain(input: VertexOutput) -> @location(0) vec4f {
  let normal = normalize(input.normal);
  let key = normalize(vec3f(-0.54, 0.83, 0.86));
  let fill = normalize(vec3f(0.72, -0.3, 0.8));
  let eye = normalize(vec3f(0.0, 0.0, view.cameraDistance) - input.position);
  let halfway = normalize(key + eye);
  let diffuse = 0.57 + 0.39 * max(dot(normal, key), 0.0) + 0.13 * max(dot(normal, fill), 0.0);
  let gloss = pow(max(dot(normal, halfway), 0.0), mix(20.0, 38.0, input.color.a));
  let sheen = gloss * mix(0.044, 0.075, input.color.a);
  let baseColor = mix(input.color.rgb, vec3f(0.43, 0.21, 0.96), input.highlighted * (1.0 - input.color.a));
  let linear = baseColor * diffuse + vec3f(sheen);
  let srgb = select(1.055 * pow(linear, vec3f(1.0 / 2.4)) - 0.055, linear * 12.92, linear < vec3f(0.0031308));
  return vec4f(srgb, 1.0);
}

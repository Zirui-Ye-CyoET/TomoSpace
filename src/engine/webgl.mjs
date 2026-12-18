// Ownership is per canvas. Context loss in View must not reset Navigate.
export function createRenderer(
  { canvas, options, vertex, fragment, onState },
  init,
) {
  const gl = canvas.getContext("webgl2", options);
  if (!gl) return null;
  const allocated = [];
  let disposed = false;
  function track(resource, release) {
    if (!resource) throw Error("WebGL allocation failed");
    allocated.push(() => gl[release](resource));
    return resource;
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    canvas.onwebglcontextlost = canvas.onwebglcontextrestored = null;
    if (!gl.isContextLost()) {
      gl.useProgram(null);
      for (const free of allocated.reverse()) free();
    }
    allocated.length = 0;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
  try {
    const program = track(gl.createProgram(), "deleteProgram");
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error("Shader allocation failed");
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const draw = init({
      gl,
      canvas,
      program,
      texture: () => track(gl.createTexture(), "deleteTexture"),
      buffer: () => track(gl.createBuffer(), "deleteBuffer"),
    });
    canvas.onwebglcontextlost = (e) => {
      e.preventDefault();
      allocated.length = 0;
      onState(null);
    };
    canvas.onwebglcontextrestored = () => {
      dispose();
      onState(undefined);
    };
    return Object.assign(
      (...args) => {
        if (disposed || gl.isContextLost()) return null;
        return draw(...args);
      },
      { dispose, canvas },
    );
  } catch (err) {
    dispose();
    throw err;
  }
}

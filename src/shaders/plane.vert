#version 300 es
 layout(location=0) in vec3 screen;
 layout(location=1) in vec2 uv;
 out vec2 sampleUV;
 void main(){gl_Position=vec4(screen,1.0);sampleUV=uv;}
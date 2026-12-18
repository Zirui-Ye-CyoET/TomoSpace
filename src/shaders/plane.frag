#version 300 es
 precision highp float;
 in vec2 sampleUV;
 uniform sampler2D plane;
 out vec4 color;
 void main(){color=vec4(texture(plane,sampleUV).rgb,1.0);}
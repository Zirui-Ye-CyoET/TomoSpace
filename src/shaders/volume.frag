#version 300 es
 precision highp float;
 uniform highp usampler3D density;
 uniform highp usampler3D labels;
 uniform vec3 palette[32];
 uniform int style;
 uniform bool gate,picking,negative;
 uniform float fade;
 uniform vec3 dx,dy,ray;
 uniform vec2 center,limits;
 uniform float opacity,polarity;
 out vec4 color;
 void main(){
  vec2 offset=gl_FragCoord.xy-center;
  vec3 o=vec3(.5)+dx*offset.x-dy*offset.y;
  vec3 d=mix(ray,vec3(1e-10),lessThan(abs(ray),vec3(1e-10)));
  vec3 a=-o/d,b=(1.-o)/d,nearV=min(a,b),farV=max(a,b);
  float start=max(max(nearV.x,nearV.y),nearV.z);
  float end=min(min(farV.x,farV.y),farV.z);
  if(end<=start)discard;
  vec3 speed=abs(ray)*vec3(textureSize(density,0));
  float steps=ceil((end-start)*max(speed.x,max(speed.y,speed.z)));
  vec3 stepV=ray*((end-start)/steps);
  vec3 first=o+start*ray+.5*stepV;
  vec4 acc=vec4(0.);
  for(int i=0;i<514;i++){
   if(float(i)>=steps)break;
   // Keep invalid and masked samples exact across GPU NaN optimizations.
   highp uint bits=texture(density,first+float(i)*stepV).r;
   if((bits & 0x7f800000u)==0x7f800000u)continue;
   float value=uintBitsToFloat(bits);
   vec3 pos=first+float(i)*stepV;
   int id=style==0?0:int(texture(labels,pos).r);
   if((style==2&&id==0)||(style==3&&id!=0))continue;
   if((id==0||gate)&&(value<limits.x||value>limits.y))continue;
   if(style==1&&id==0&&fade==0.)continue;
   if(picking){
    highp ivec3 dims=textureSize(density,0);
    highp ivec3 ijk=clamp(ivec3(pos*vec3(dims)),ivec3(0),dims-1);
    highp int n=ijk.x+dims.x*(ijk.y+dims.y*ijk.z);
    color=vec4(n&255,(n>>8)&255,(n>>16)&255,128+(n>>24))/255.;
    return;
   }
   float t=limits.x==limits.y?.5:(value-limits.x)/(limits.y-limits.x);
   float weight=polarity==0.?1.:mix(.08,1.,polarity>0.?t:1.-t);
   float alpha=opacity*weight*(1.-acc.a);
   vec3 tint=vec3(.84,.94,1.);
   if(id!=0){
    tint=palette[id-1];
    alpha=min(1.,opacity*3.)*(gate?weight:1.)*(1.-acc.a);
   }else if(style==1)alpha*=fade;
   float shade=1.-.62*(float(i)/steps);
   vec3 rgb=tint*shade;
   if(negative&&id==0)rgb=vec3(1.)-rgb;
   acc+=vec4(rgb,1.)*alpha;
   if(acc.a>.995)break;
  }
  color=negative&&!picking?vec4(acc.rgb+vec3(1.-acc.a),1.):acc;
 }
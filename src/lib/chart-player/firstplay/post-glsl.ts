const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
`;

const COMMON = `${HEAD}
const vec3 LUM = vec3(0.2125, 0.7154, 0.0721);
float smooth01(float x) {
	x = clamp(x, 0.0, 1.0);
	return x * x * (3.0 - 2.0 * x);
}
float ratio(float a, float b) {
	if (b != 0.0) return a / b;
	return a > 0.0 ? 1e30 : (a < 0.0 ? -1e30 : 0.0);
}
float powPos(float x, float y) {
	return x > 0.0 ? exp2(log2(x) * y) : 0.0;
}
float tri(float x) {
	return 1.0 - abs(2.0 * fract(abs(x) * 0.5) - 1.0);
}
vec2 tri2(vec2 v) {
	return vec2(tri(v.x), tri(v.y));
}
`;

const FRAG = `${COMMON}
in vec2 v_uv;
out vec4 o;
uniform sampler2D u_main;
`;

export const QUAD_VS = `${HEAD}
layout(location = 0) in vec2 a_corner;
out vec2 v_uv;
void main() {
	v_uv = a_corner * 0.5 + 0.5;
	gl_Position = vec4(a_corner, 0.0, 1.0);
}
`;

export const COPY_FS = `${FRAG}
void main() {
	o = texture(u_main, v_uv);
}
`;

export const ESC_FS = `${FRAG}
uniform float u_bright;
uniform float u_sat;
uniform float u_contrast;
uniform vec3 u_avg;
void main() {
	vec4 c = texture(u_main, v_uv);
	float l = dot(c.rgb, LUM);
	vec3 s = l + u_sat * (c.rgb - l);
	vec3 k = u_avg + u_contrast * (s - u_avg);
	o = vec4(k * u_bright, c.a);
}
`;

export const BLOOM_LUM_FS = `${FRAG}
uniform float u_threshold;
void main() {
	vec3 c = texture(u_main, v_uv).rgb;
	float l = dot(c, LUM);
	vec3 half_sat = l + 0.5 * (c - l);
	o = vec4(half_sat * clamp(l - u_threshold, 0.0, 1.0) / max(l, 1e-5), 1.0);
}
`;

export const KAWASE_DOWN_FS = `${FRAG}
uniform float u_radius;
uniform vec2 u_texel;
void main() {
	vec2 h = 0.5 * (u_radius + 1.0) * u_texel;
	vec4 sum = 4.0 * texture(u_main, v_uv);
	sum += texture(u_main, v_uv + vec2(-h.x, -h.y));
	sum += texture(u_main, v_uv + vec2(h.x, h.y));
	sum += texture(u_main, v_uv + vec2(-h.x, h.y));
	sum += texture(u_main, v_uv + vec2(h.x, -h.y));
	o = sum * 0.125;
}
`;

export const KAWASE_UP_FS = `${FRAG}
uniform float u_radius;
uniform vec2 u_texel;
void main() {
	vec2 r = (u_radius + 1.0) * u_texel;
	vec2 h = 0.5 * r;
	vec4 edge = texture(u_main, v_uv + vec2(-r.x, 0.0)) + texture(u_main, v_uv + vec2(r.x, 0.0))
		+ texture(u_main, v_uv + vec2(0.0, r.y)) + texture(u_main, v_uv + vec2(0.0, -r.y));
	vec4 diag = texture(u_main, v_uv + vec2(-h.x, h.y)) + texture(u_main, v_uv + vec2(h.x, h.y))
		+ texture(u_main, v_uv + vec2(h.x, -h.y)) + texture(u_main, v_uv + vec2(-h.x, -h.y));
	o = (edge + 2.0 * diag) * 0.083329998;
}
`;

export const BLOOM_MIX_FS = `${FRAG}
uniform sampler2D u_blur;
uniform float u_intensity;
uniform vec4 u_color;
void main() {
	float k = clamp(u_intensity - 1.0, 0.0, 1.0);
	vec3 b = texture(u_blur, v_uv).rgb;
	b = mix(b, b * b, k);
	vec4 c = texture(u_main, v_uv);
	o = vec4(clamp(1.0 - (1.0 - b * u_color.rgb) * (1.0 - c.rgb), 0.0, 1.0), c.a);
}
`;

export const RADIAL_DOWN_FS = `${FRAG}
uniform float u_radius;
uniform float u_deform;
uniform vec2 u_center;
uniform int u_count;
void main() {
	vec2 d = v_uv - u_center;
	float len = length(d);
	vec2 shift = d / max(len, 1e-5) * powPos(len * u_deform, u_radius);
	vec4 acc = texture(u_main, v_uv);
	for (int i = 0; i < 10; i++) {
		if (i >= u_count) break;
		acc += texture(u_main, v_uv - shift * 0.1 * float(i + 1));
	}
	o = acc / float(u_count == 0 ? 1 : u_count);
}
`;

export const RADIAL_MIX_FS = `${FRAG}
uniform sampler2D u_down;
uniform float u_radius;
uniform vec2 u_center;
void main() {
	float dist = length(v_uv - u_center);
	float w = max(u_radius * 0.15, 0.18);
	float m = smooth01(ratio(dist - 0.18, w - 0.18));
	o = mix(texture(u_main, v_uv), texture(u_down, v_uv), m);
}
`;

export const RGB_SHIFT_FS = `${FRAG}
uniform float u_deform;
uniform float u_radius;
uniform vec2 u_center;
void main() {
	vec2 d = v_uv - u_center;
	float len = length(d);
	vec2 shift = len > 0.0 ? d / len * powPos(len * u_deform, u_radius) : vec2(0.0);
	o = vec4(
		texture(u_main, v_uv).r,
		texture(u_main, v_uv - shift * 0.33).g,
		texture(u_main, v_uv - shift * 0.66).b,
		0.0
	);
}
`;

export const VIGNETTE_FS = `${FRAG}
uniform sampler2D u_noise;
uniform vec2 u_center;
uniform float u_smooth;
uniform float u_radius;
uniform float u_dark;
uniform float u_line;
uniform float u_noiseOn;
void main() {
	float v = smooth01(ratio(length(v_uv - u_center) - u_radius, u_smooth));
	float f = abs(1.0 - v * u_dark);
	float s = max((sin(v_uv.y * 850.0) * 0.5 - 0.25) * 4.0, 0.0);
	s = s * s * (3.0 - 2.0 * s);
	vec4 c = texture(u_main, v_uv);
	vec3 base = u_noiseOn > 0.5 ? max(c.rgb, texture(u_noise, v_uv).rgb * 0.4) : c.rgb;
	o = vec4((base + s * u_line) * f, c.a);
}
`;

export const NOISE_FS = `${COMMON}
out vec4 o;
uniform vec4 u_sinTime;
uniform float u_bright;
uniform float u_sat;
float grain(vec2 p, vec2 shift, float lift) {
	float a = fract(p.x * 0.1031 + shift.x) + lift;
	float b = fract(p.y * 0.1031 + shift.y) + lift;
	float d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
	float ad = a + d;
	return fract(ad * (ad + (b + d)));
}
vec3 toHsv(vec3 c) {
	float hi = max(c.r, max(c.g, c.b));
	float lo = min(c.r, min(c.g, c.b));
	float span = hi - lo;
	float hue = 0.0;
	if (span > 0.0) {
		if (hi == c.r) hue = (c.g - c.b) / span;
		else if (hi == c.g) hue = 2.0 + (c.b - c.r) / span;
		else hue = 4.0 + (c.r - c.g) / span;
		hue = fract(hue / 6.0);
	}
	return vec3(hue, hi > 0.0 ? span / hi : 0.0, hi);
}
vec3 fromHsv(float h, float s, float v) {
	vec3 k = clamp(abs(fract(h + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
	return v * mix(vec3(1.0), k, s);
}
void main() {
	vec2 p = gl_FragCoord.xy * u_sinTime.xy;
	float b = grain(p, vec2(6.09623432, 8.60783958), 0.322998047);
	float g = grain(p, vec2(4.41411209, 2.25424623), 0.374389648);
	float r = grain(p, vec2(1.52148008, 7.41844368), 0.124023438);
	vec3 hsv = toHsv(vec3(r, g, b));
	o = vec4(clamp(fromHsv(hsv.x, hsv.y * u_sat, hsv.z * u_bright), 0.0, 1.0), 1.0);
}
`;

export const GLITCH_VS = `${HEAD}
layout(location = 0) in vec2 a_corner;
out vec2 v_uv;
flat out vec2 v_d1;
flat out vec2 v_d2;
flat out vec2 v_d3;
flat out vec3 v_k;
uniform vec4 u_time;
uniform float u_cosT;
uniform vec2 u_str1;
uniform vec2 u_str2;
uniform vec2 u_str3;
uniform vec3 u_speed;
float scramble(float a, float k1, float k2) {
	float q = (a + k1) * (a + k2);
	return fract(2.0 * q * q);
}
vec2 layer(float t, vec2 strength) {
	float a = fract(t * 0.1031 + 0.546);
	float b = fract(t * 0.1031 + 0.153);
	vec2 r = vec2(scramble(a, 33.5540237, 0.224023432), scramble(b, 33.80439, 0.474389642)) * u_cosT;
	float len = length(r);
	return len > 0.0 ? r / len * strength : vec2(0.0);
}
void main() {
	v_uv = a_corner * 0.5 + 0.5;
	v_d1 = layer(u_time.y * u_speed.x, u_str1);
	v_d2 = layer(u_time.z * u_speed.y, u_str2);
	v_d3 = layer(u_time.w * u_speed.z, u_str3);
	vec3 g = fract(u_time.yzw * 0.1031 + vec3(0.1919, 0.81, 0.1145));
	v_k = vec3(
		scramble(g.x, 33.4939346, 0.16393432),
		scramble(g.y, 34.2789078, 0.948907495),
		scramble(g.z, 34.0607834, 0.730783105)
	);
	gl_Position = vec4(a_corner, 0.0, 1.0);
}
`;

export const GLITCH_FS = `${FRAG}
flat in vec2 v_d1;
flat in vec2 v_d2;
flat in vec2 v_d3;
flat in vec3 v_k;
uniform sampler2D u_glitch;
uniform float u_range;
uniform float u_split;
void main() {
	vec3 g = (texture(u_glitch, v_uv).rgb - 0.5) * u_range;
	vec2 uvR = v_uv + g.r * v_d1 * v_k.x;
	vec2 uvG = uvR + g.g * v_d2 * v_k.y;
	vec2 uvB = uvG + g.b * v_d3 * v_k.z;
	o = u_split > 0.5
		? vec4(texture(u_main, uvR).r, texture(u_main, uvG).g, texture(u_main, uvB).b, 1.0)
		: texture(u_main, uvB);
}
`;

export const DOG_VS = `${HEAD}
layout(location = 0) in vec2 a_corner;
out vec2 v_uv;
out vec2 v_q;
uniform float u_aspect;
uniform float u_scale;
void main() {
	v_uv = a_corner * 0.5 + 0.5;
	v_q = (v_uv - 0.5) * vec2(u_aspect, 1.0) / max(u_scale, 1e-5);
	gl_Position = vec4(a_corner, 0.0, 1.0);
}
`;

export const DOG_FS = `${FRAG}
in vec2 v_q;
uniform sampler2D u_displace;
uniform sampler2D u_gmap;
uniform sampler2DArray u_wire;
uniform vec4 u_time;
uniform vec2 u_wireTexel;
uniform float u_frames;
uniform float u_seam;
uniform float u_cmR;
uniform float u_cmS;
uniform float u_emR;
uniform float u_emS;
uniform float u_dStrength;
uniform vec2 u_dOffset;
uniform vec2 u_dScale;
uniform float u_dSpeed;
uniform vec2 u_nOffset;
uniform vec2 u_nScale;
uniform float u_nMove;
uniform float u_nEvolve;
uniform float u_gmBright;
uniform float u_gmContrast;
uniform vec2 u_gmOffset;
uniform vec2 u_gmScale;
uniform vec3 u_cColor;
uniform vec3 u_eColor;
uniform float u_blend;
void main() {
	float r = length(v_q);
	float th = r > 0.0 ? atan(v_q.y, v_q.x) : 0.0;
	vec2 polar = vec2(r, th);
	vec2 dUV = tri2((polar + u_time.x * u_dSpeed + u_dOffset - 0.5) * u_dScale + 0.5);
	float dd = (texture(u_displace, dUV).r - 0.5) * u_dStrength;
	vec2 nUV = tri2((polar + u_time.x * u_nMove + u_nOffset - 0.5) * u_nScale + dd + 0.5);
	nUV = nUV * (1.0 - u_wireTexel) + 0.5 * u_wireTexel;
	float x = ratio(u_time.y * u_nEvolve, u_frames);
	float f = sign(x) * fract(abs(x)) * u_frames;
	float l0 = floor(f);
	float l1 = l0 + 1.0;
	if (l1 >= u_frames) l1 -= u_frames;
	float n = mix(texture(u_wire, vec3(nUV, l0)).r, texture(u_wire, vec3(nUV, l1)).r, fract(f));
	n *= smooth01(ratio(3.14159274 - abs(th), u_seam * 3.14159274));
	float R = abs(r + dd);
	float cm = smooth01((R - u_cmR) / max(u_cmS, 1e-5));
	float em = smooth01((R - u_emR) / max(u_emS, 1e-5));
	float m = clamp(n * cm + em, 0.0, 1.0);
	vec3 tint = m * mix(vec3(1.0), mix(u_cColor, u_eColor, u_blend), clamp(u_blend, 0.0, 1.0));
	vec4 base = texture(u_main, v_uv);
	float gm = texture(u_gmap, (v_uv + u_gmOffset - 0.5) * u_gmScale + 0.5).r;
	gm = clamp(((gm - 0.5) * u_gmContrast + 0.5) * u_gmBright, 0.0, 1.0);
	o = vec4(mix(base.rgb, abs(base.rgb - tint), gm), base.a);
}
`;

export const LENS_FS = `${FRAG}
uniform vec2 u_center;
uniform float u_size;
uniform float u_conv;
uniform float u_edge;
uniform float u_aspect;
void main() {
	vec2 far = max(u_center, 1.0 - u_center);
	float maxD = max(length(vec2(far.x * u_aspect, far.y)) * u_size, 1e-5);
	vec2 d = v_uv - u_center;
	float k = length(vec2(d.x * u_aspect, d.y)) / maxD;
	k *= k;
	vec2 p = u_center + d * (1.0 - k * u_conv);
	float e = min(min(p.x, 1.0 - p.x), min(p.y, 1.0 - p.y));
	float w = smooth01(e / max(u_edge, 1e-5));
	o = texture(u_main, p) * w;
}
`;

export const BAND_FS = `${FRAG}
uniform vec2 u_pos;
uniform vec2 u_normal;
uniform float u_width;
uniform float u_smooth;
uniform float u_bright;
void main() {
	float s = dot(v_uv - u_pos, u_normal);
	float m = 1.0 - smooth01((abs(s) - 0.5 * u_width) / max(u_smooth, 1e-5));
	vec4 c = texture(u_main, v_uv);
	vec3 c1 = mix(c.rgb, 1.0 - c.rgb, clamp(m * u_bright, 0.0, 1.0));
	float l = dot(c1, LUM);
	o = vec4(l + (1.0 - 2.0 * m) * (c1 - l), c.a);
}
`;

export const SLASH_FS = `${FRAG}
uniform vec4 u_pos[5];
uniform vec4 u_normal[5];
uniform vec4 u_offset[5];
uniform vec4 u_strength[5];
uniform int u_count;
uniform vec4 u_light;
uniform float u_lightStrength;
uniform float u_falloff;
void main() {
	vec2 p = v_uv;
	vec3 glow = vec3(0.0);
	for (int i = 4; i >= 0; i--) {
		if (i >= u_count) continue;
		float d = dot(p - u_pos[i].xy, u_normal[i].xy);
		glow += u_light.rgb * (u_strength[i].x * u_lightStrength) * exp(-abs(d) * u_falloff);
		p += (d < 0.0 ? -1.0 : 1.0) * u_offset[i].xy;
	}
	p = tri2(p);
	vec4 c = textureGrad(u_main, p, dFdx(v_uv), dFdy(v_uv));
	o = vec4(c.rgb + glow, c.a);
}
`;

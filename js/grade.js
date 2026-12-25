// Rendu photographique du monde extérieur : contraste, saturation, hautes lumières douces. À inclure avant la conversion sRGB.
import * as THREE from '../vendor/three.module.min.js';
THREE.ShaderChunk.photo = `{ vec3 k_ = max(gl_FragColor.rgb, 0.); float l_ = dot(k_, vec3(.25,.65,.10)); k_ = mix(vec3(l_), k_, 1.16); k_ = max(k_, 0.); l_ = max(dot(k_, vec3(.25,.65,.10)), 1e-4); float m_ = l_ * mix(.70, 1.12, smoothstep(0., .42, l_)); m_ = m_ < .62 ? m_ : .62 + (1. - exp(-(m_ - .62) / .38)) * .38; gl_FragColor.rgb = k_ * (m_ / l_); }`;

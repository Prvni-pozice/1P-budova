// haze.js — opar, který leží při zemi (převzato z Windflightu, zmenšeno na
// měřítko pozemku). Vestavěná mlha zná jen vzdálenost, takže střecha i trávník
// ve stejné dálce bledly stejně a okolí vypadalo jako zelený talíř.
// Přepisuje sdílené kusy shaderu → volat JEDNOU, než se cokoli vykreslí.
import * as THREE from 'three'

/** @param H výška, ve které opar zeslábne na 37 % [m] */
export function installHaze(H = 60) {
  const C = THREE.ShaderChunk
  if (!C.fog_pars_fragment.includes('vFogRay')) {
    C.fog_pars_vertex += '\n#ifdef USE_FOG\n\tvarying vec3 vFogRay;\n#endif'
    C.fog_pars_fragment += '\n#ifdef USE_FOG\n\tvarying vec3 vFogRay;\n#endif'
    C.fog_vertex += '\n#ifdef USE_FOG\n\tvFogRay = mvPosition.xyz * mat3( viewMatrix );\n#endif'
  }
  C.fog_fragment = /* glsl */`
#ifdef USE_FOG
	#ifdef FOG_EXP2
		float wfK = vFogRay.y / ${H.toFixed(1)};
		float wfT = abs( wfK ) < 0.001 ? 1.0 : ( 1.0 - exp( - wfK ) ) / wfK;
		float wfOd = fogDensity * length( vFogRay ) * exp( - max( cameraPosition.y, 0.0 ) / ${H.toFixed(1)} ) * wfT;
		// kvadratický člen drží úplnou dálku: obzor musí splynout s oblohou
		float fogFactor = 1.0 - exp( - wfOd - 0.6 * fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`
}

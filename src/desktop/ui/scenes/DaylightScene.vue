<template>
	<!-- A morning sky over blue hills. Drawn, so it costs no download beyond its own few lines. -->
	<svg aria-hidden="true" class="dk-scene" preserveAspectRatio="xMidYMax slice" viewBox="0 0 1440 900">
		<defs>
			<linearGradient id="b-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd0ff" /><stop offset=".5" stop-color="#d6ecff" /><stop offset=".8" stop-color="#fff1df" /><stop offset="1" stop-color="#ffe2c2" /></linearGradient>
			<radialGradient id="b-sun" cx=".7" cy=".3" r=".35"><stop offset="0" stop-color="#fff" stop-opacity=".95" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></radialGradient>
		</defs>
		<rect width="1440" height="900" fill="url(#b-sky)" />
		<rect width="1440" height="900" fill="url(#b-sun)" />
		<g fill="#fff" opacity=".85"><ellipse cx="260" cy="170" rx="120" ry="26" /><ellipse cx="340" cy="150" rx="80" ry="24" /><ellipse cx="1180" cy="250" rx="140" ry="24" /><ellipse cx="1090" cy="232" rx="70" ry="20" /></g>
		<path d="M0 560 L150 470 L260 530 L420 400 L560 510 L700 440 L860 540 L1010 430 L1160 520 L1300 450 L1440 520 L1440 900 L0 900Z" fill="#a9cdf3" />
		<path d="M0 640 C170 580 300 620 470 580 C640 540 780 620 950 580 C1110 545 1280 600 1440 560 L1440 900 L0 900Z" fill="#7fb0e6" />
		<path d="M0 720 C220 670 420 710 640 668 C820 634 1020 700 1220 664 C1320 648 1390 660 1440 650 L1440 900 L0 900Z" fill="#5a90d4" />
		<path d="M0 800 C240 760 520 790 760 760 C1000 730 1240 780 1440 750 L1440 900 L0 900Z" fill="#3d70b8" />
		<g transform="translate(1130 690)"><path d="M0 46 L0 16 L30 -6 L60 16 L60 46Z" fill="#1d3a6b" /><rect x="10" y="22" width="12" height="11" rx="1" fill="#ffd27a" /><rect x="36" y="22" width="12" height="11" rx="1" fill="#ffd27a" /><rect x="44" y="-2" width="7" height="12" fill="#1d3a6b" /></g>
	</svg>
</template>

<script>
export default {
	name: 'DaylightScene',
}
</script>

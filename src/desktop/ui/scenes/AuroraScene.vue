<template>
	<!-- Northern lights over dark hills: the default look. Drawn, so it costs no download beyond its own few lines. -->
	<svg aria-hidden="true" class="dk-scene" preserveAspectRatio="xMidYMax slice" viewBox="0 0 1440 900">
		<defs>
			<linearGradient id="c-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050a1c" /><stop offset=".6" stop-color="#0b1d3a" /><stop offset="1" stop-color="#12314a" /></linearGradient>
			<linearGradient id="c-r1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3cf0b4" stop-opacity="0" /><stop offset=".35" stop-color="#3cf0b4" stop-opacity=".75" /><stop offset=".7" stop-color="#4fb8ff" stop-opacity=".7" /><stop offset="1" stop-color="#a070ff" stop-opacity="0" /></linearGradient>
			<linearGradient id="c-r2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a070ff" stop-opacity="0" /><stop offset=".4" stop-color="#c46cff" stop-opacity=".6" /><stop offset=".8" stop-color="#3cf0b4" stop-opacity=".55" /><stop offset="1" stop-color="#3cf0b4" stop-opacity="0" /></linearGradient>
			<filter id="c-blur" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="34" /></filter>
		</defs>
		<rect width="1440" height="900" fill="url(#c-sky)" />
		<g filter="url(#c-blur)"><path d="M-60 330 C240 150 520 420 800 260 C1040 130 1260 300 1500 180 L1500 300 C1260 420 1040 260 800 400 C520 560 240 300 -60 460Z" fill="url(#c-r1)" /><path d="M-60 470 C260 340 560 560 860 420 C1100 310 1300 440 1500 360 L1500 440 C1300 520 1100 400 860 520 C560 660 260 440 -60 560Z" fill="url(#c-r2)" /></g>
		<g fill="#fff"><circle cx="180" cy="90" r="1.3" opacity=".9" /><circle cx="420" cy="130" r="1" opacity=".7" /><circle cx="660" cy="60" r="1.4" opacity=".9" /><circle cx="930" cy="110" r="1" opacity=".7" /><circle cx="1120" cy="70" r="1.2" opacity=".8" /><circle cx="1320" cy="150" r="1" opacity=".6" /><circle cx="560" cy="180" r="1" opacity=".5" /></g>
		<path d="M0 640 L150 560 L260 610 L420 500 L560 600 L700 540 L860 620 L1010 530 L1160 610 L1300 550 L1440 610 L1440 900 L0 900Z" fill="#0c2238" />
		<path d="M0 720 C220 670 420 710 640 668 C820 634 1020 700 1220 664 C1320 648 1390 660 1440 650 L1440 900 L0 900Z" fill="#081729" />
		<path d="M0 800 C240 760 520 790 760 760 C1000 730 1240 780 1440 750 L1440 900 L0 900Z" fill="#050f1d" />
		<g transform="translate(1010 690)"><path d="M0 46 L0 16 L30 -6 L60 16 L60 46Z" fill="#030912" /><rect x="10" y="22" width="12" height="11" rx="1" fill="#ffc35c" /><rect x="36" y="22" width="12" height="11" rx="1" fill="#ffc35c" opacity=".8" /><rect x="44" y="-2" width="7" height="12" fill="#030912" /></g>
	</svg>
</template>

<script>
export default {
	name: 'AuroraScene',
}
</script>

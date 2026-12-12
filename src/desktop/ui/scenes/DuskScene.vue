<template>
	<!-- A sunset over the hills. Drawn, so it costs no download beyond its own few lines. -->
	<svg aria-hidden="true" class="dk-scene" preserveAspectRatio="xMidYMax slice" viewBox="0 0 1440 900">
		<defs>
			<linearGradient id="a-sky" x1="0" x2="0" y1="0" y2="1">
				<stop offset="0" stop-color="#0d1430" />
				<stop offset=".26" stop-color="#2c2f66" />
				<stop offset=".44" stop-color="#8a4f7d" />
				<stop offset=".56" stop-color="#e98f63" />
				<stop offset=".66" stop-color="#f6c27a" />
			</linearGradient>
			<radialGradient id="a-sun" cx=".62" cy=".6" r=".45"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".85" /><stop offset="1" stop-color="#ffd9a0" stop-opacity="0" /></radialGradient>
			<filter id="a-soft"><feGaussianBlur stdDeviation="1.2" /></filter>
		</defs>
		<rect width="1440" height="900" fill="url(#a-sky)" />
		<rect width="1440" height="900" fill="url(#a-sun)" />
		<g fill="#fff"><circle cx="180" cy="90" r="1.3" opacity=".8" /><circle cx="420" cy="150" r="1" opacity=".6" /><circle cx="660" cy="60" r="1.4" opacity=".8" /><circle cx="930" cy="120" r="1" opacity=".6" /><circle cx="1120" cy="70" r="1.2" opacity=".7" /><circle cx="300" cy="250" r="1" opacity=".45" /><circle cx="800" cy="210" r="1" opacity=".5" /></g>
		<path d="M0 560 L150 470 L260 530 L420 400 L560 510 L700 440 L860 540 L1010 430 L1160 520 L1300 450 L1440 520 L1440 900 L0 900Z" fill="#5b3f78" opacity=".75" />
		<path d="M0 640 C170 580 300 620 470 580 C640 540 780 620 950 580 C1110 545 1280 600 1440 560 L1440 900 L0 900Z" fill="#3a2c5c" />
		<path d="M0 720 C220 670 420 710 640 668 C820 634 1020 700 1220 664 C1320 648 1390 660 1440 650 L1440 900 L0 900Z" fill="#221b3d" />
		<path d="M0 800 C240 760 520 790 760 760 C1000 730 1240 780 1440 750 L1440 900 L0 900Z" fill="#140f29" />
		<g transform="translate(1010 690)"><path d="M0 46 L0 16 L30 -6 L60 16 L60 46Z" fill="#0d0a1c" /><rect x="10" y="22" width="12" height="11" rx="1" fill="#ffc35c" /><rect x="36" y="22" width="12" height="11" rx="1" fill="#ffc35c" opacity=".8" /><rect x="44" y="-2" width="7" height="12" fill="#0d0a1c" /></g>
	</svg>
</template>

<script>
export default {
	name: 'DuskScene',
}
</script>

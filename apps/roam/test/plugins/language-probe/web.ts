// A deliberately partial catalog: the language picker discovers another language and other messages fall back.

import { defineFacet, Translations } from "@knolo/roam/v1";

export default defineFacet((_host, self) => {
	self.contribute(Translations, [
		{
			namespace: "knolo.chrome",
			locale: "de",
			messages: {
				language: "Sprache",
				browserLanguage: "Browsersprache",
				signIns: "Deine Anmeldungen",
			},
		},
		{ namespace: "knolo.chrome", locale: "de-DE-u-co-phonebk", messages: {} },
		{ namespace: "knolo.chrome", locale: "de-Latn-DE-variant1-variant2-variant3", messages: {} },
	]);
});

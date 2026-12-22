// Spanish catalog for knolo.docs.

import type { MessagesOf, Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/docs";

export const catalog = {
	namespace: "knolo.docs",
	locale: "es",
	messages: {
		kindTitle: "Documentación",
		toolsNote: "Los agentes pueden consultar la documentación de Knolo Roam y de sus complementos.",
		toolsHidden:
			"Desactivado aquí: los agentes de aquí y de los lugares inferiores no reciben herramientas de documentación.",
		toolList: "Listar la documentación y sus resúmenes",
		toolRead: "Leer la documentación y sus secciones",
	} satisfies MessagesOf<typeof messages>,
} satisfies Translation;

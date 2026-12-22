// Spanish catalog for knolo.sign-in.

import { formatTime, type MessagesOf, type Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/sign-in";

/** When a device link stops working: its hour and minute. */
const UNTIL: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

export const catalog = {
	namespace: "knolo.sign-in",
	locale: "es",
	messages: {
		owner: "Enlace de propietario",
		invite: "Enlace de invitación",
		link: "Enlace de inicio de sesión",
		signingIn: "Iniciando sesión…",
		linkUsed: "Este enlace ya se usó o caducó.",
		stillSignedIn: (name: string) => `Ya tienes la sesión iniciada como ${name}.`,
		nextTime: (address: string) =>
			`La próxima vez, abre Knolo en ${address}: este navegador mantiene la sesión iniciada.`,
		continueToKnolo: "Ir a Knolo",
		yourName: "Tu nombre",
		yourNameHint: "El nombre que ven las demás personas aquí.",
		join: "Unirse",
		refusedInvalid: "Este enlace ya se usó o no es un enlace de invitación válido.",
		refusedExpired: "Este enlace caducó. Pide uno nuevo a quien te lo envió.",
		refusedGone: "El lugar al que lleva este enlace ya no existe.",
		refusedInviter:
			"Quien creó este enlace ya no puede invitar a personas aquí. Pide un enlace nuevo a alguien de allí.",
		refusedGroupGone: "El grupo al que te añade este enlace ya no existe. Pide un enlace nuevo a quien te lo envió.",
		linkFailed: "Algo salió mal. Recarga la página para volver a intentarlo.",
		ownerNotSignedOut: "Aquí no se puede cerrar la sesión de los propietarios.",
		noAccess: (owner: string) => `No tienes acceso a este Knolo. Pide a ${owner} que lo comparta contigo.`,
		relayedSignInFailed: "No se pudo iniciar tu sesión en este Knolo. Recarga para volver a intentarlo.",
		signInAnotherDevice: "Iniciar sesión en otro dispositivo",
		signInAnotherBrowser: "Iniciar sesión en otro navegador de este dispositivo",
		deviceLinkHint:
			"Un enlace de un solo uso inicia tu sesión en un navegador o dispositivo más. Ábrelo allí o escanea su código QR.",
		deviceLinkHere:
			"Un enlace de un solo uso inicia tu sesión en un navegador más, solo en este dispositivo: este Knolo no tiene ningún nombre de host al que lleguen otros dispositivos.",
		newDeviceLink: "Crear un enlace nuevo",
		deviceLinkOpen: (until: number) =>
			`Abre este enlace en el otro dispositivo antes de las ${formatTime(until, UNTIL)}. Funciona una vez; un enlace nuevo lo reemplaza.`,
		deviceLinkLabel: "Enlace de inicio de sesión",
		deviceLinkQr: "El enlace de inicio de sesión como código QR",
		deviceLinkOpenHere: (until: number) =>
			`Abre este enlace en otro navegador de este dispositivo antes de las ${formatTime(until, UNTIL)}. Funciona una vez; un enlace nuevo lo reemplaza.`,
		deviceLinkExpired: "El enlace caducó. Crea uno nuevo.",
		copy: "Copiar",
		linkNoAddress:
			"Un enlace de inicio de sesión necesita la dirección propia de este Knolo, y esta página llega a través de un servidor intermediario. Dale al Knolo una dirección pública o crea el enlace donde se ejecuta Knolo.",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;

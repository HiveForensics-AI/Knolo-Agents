// Traditional Chinese catalog for knolo.sign-in.

import { formatTime, type MessagesOf, type Translation } from "@knolo/roam/v1";
import type { messages } from "@knolo/roam/v1/sign-in";
import { spaced } from "./spacing.ts";

/** When a device link stops working: its hour and minute. */
const UNTIL: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

export const catalog = {
	namespace: "knolo.sign-in",
	locale: "zh-Hant",
	messages: {
		owner: "擁有者連結",
		invite: "邀請連結",
		link: "登入連結",
		signingIn: "登入中…",
		linkUsed: "此連結已用完或已過期。",
		stillSignedIn: (name: string) => `您已經以${spaced(name)}的身分登入。`,
		nextTime: (address: string) => `下次請在 ${address} 開啟 Knolo：這個瀏覽器會保持登入。`,
		continueToKnolo: "前往 Knolo",
		yourName: "您的名稱",
		yourNameHint: "此處其他人會看到的名稱。",
		join: "加入",
		refusedInvalid: "此連結已用完，或不是有效的邀請連結。",
		refusedExpired: "此連結已過期。請向傳送連結的人索取新的連結。",
		refusedGone: "此連結指向的位置已不存在。",
		refusedInviter: "建立此連結的人已無法邀請他人加入這裡。請向那裡的其他人索取新的連結。",
		refusedGroupGone: "此連結要將您加入的群組已不存在。請向傳送連結的人索取新的連結。",
		linkFailed: "發生錯誤。請重新載入頁面再試一次。",
		ownerNotSignedOut: "無法在此登出擁有者。",
		noAccess: (owner: string) => `您沒有此 Knolo 的存取權。請向${spaced(owner)}要求共用此 Knolo。`,
		relayedSignInFailed: "無法讓您登入此 Knolo。請重新載入再試一次。",
		signInAnotherDevice: "登入另一部裝置",
		signInAnotherBrowser: "登入這部裝置上的另一個瀏覽器",
		deviceLinkHint: "一次性連結可讓另一個瀏覽器或裝置以您的身分登入。請在該處開啟連結，或掃描它的 QR 碼。",
		deviceLinkHere:
			"一次性連結可讓另一個瀏覽器以您的身分登入，但僅限這部裝置：此 Knolo 沒有其他裝置能連線的主機名稱。",
		newDeviceLink: "建立新連結",
		deviceLinkOpen: (until: number) =>
			`請在 ${formatTime(until, UNTIL)} 之前於另一部裝置上開啟此連結。連結只能使用一次；建立新連結後，舊連結即失效。`,
		deviceLinkLabel: "登入連結",
		deviceLinkQr: "登入連結的 QR 碼",
		deviceLinkOpenHere: (until: number) =>
			`請在 ${formatTime(until, UNTIL)} 之前於這部裝置的另一個瀏覽器中開啟此連結。連結只能使用一次；建立新連結後，舊連結即失效。`,
		deviceLinkExpired: "連結已過期。請建立新的連結。",
		copy: "複製",
		linkNoAddress:
			"登入連結需要此 Knolo 自己的網址，但此頁面是透過中繼連線的。請為 Knolo 設定公開網址，或在 Knolo 執行的地方建立連結。",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;

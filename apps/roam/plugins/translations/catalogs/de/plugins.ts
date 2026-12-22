// The built-in plugins' titles and descriptions in German, by plugin name (their `plugin.json`s' English otherwise).

import type { PluginTextsEntry } from "@knolo/roam/v1/web";

/** Every built-in plugin's German title and description. */
export const pluginTexts: PluginTextsEntry = {
	locale: "de",
	plugins: {
		"knolo.agent-to-agent": {
			title: "Agent zu Agent",
			description:
				"Der Hauptagent einer Sitzung schreibt den Agenten anderer Sitzungen seines Agentennetzes, stellt ihnen Fragen, stoppt sie und antwortet denen, die ihm geschrieben haben.",
		},
		"knolo.auth": {
			title: "Anmeldemethoden",
			description:
				"Anmeldeabläufe mit externen Diensten: Versuche und ihre Formulare sowie Rückleitungen aus dem Browser, die Knolos eigener Callback entgegennimmt.",
		},
		"knolo.backup": {
			title: "Sicherung",
			description:
				"Sicherungsziele, Hochladen und Wiederherstellung sowie das, was eine Wiederherstellung zusätzlich zum wiederhergestellten Knolo übernimmt.",
		},
		"knolo.canvas": {
			title: "Board",
			description:
				"Gemeinsame Boards, auf denen Personen und Agenten zusammen skizzieren, live, mit den Zeigern aller.",
		},
		"knolo.chrome": {
			title: "Seitenrahmen",
			description:
				"Der Rahmen der Seite: der App-Wechsler und die Kacheln, die Plugins-Seite, die Einstellungen der Person, Darstellung und Sprache.",
		},
		"knolo.coding": {
			title: "Programmieren",
			description: "Die Programmier-App und ihre Arbeitsbereichsarten: Projekte und ihre Sitzungen.",
		},
		"knolo.commands": {
			title: "Befehle und Tasten",
			description: "Befehle, die Befehlspalette und Tastenkürzel, mit einem Editor für die Tasten einer Person.",
		},
		"knolo.control": {
			title: "Plugins",
			description:
				"Die Sicht des Eigentümers auf die Plugins: ihr Status, Anwenden und Neustart, für Personen und Agenten.",
		},
		"knolo.context": {
			title: "Kontextwerkzeuge",
			description:
				"Die Werkzeuge der Agenten über ihren eigenen Kontext: frühere Nachrichten ihrer Unterhaltung durchsuchen und lesen und an einen neuen Kontext übergeben.",
		},
		"knolo.debug": {
			title: "Sitzungsinfo",
			description:
				"Sitzungsinfo: ein Einblick zur Fehlersuche in eine Sitzung, ihre Unterhaltungen, den aufgelösten Prompt und die Werkzeuge, eine Aufzeichnung jedes Laufs, ihre Durable-Tasks und Dokumente und wo sie gespeichert ist.",
		},
		"knolo.docs": {
			title: "Dokumentation",
			description:
				"Sagt jedem Agenten, was Knolo und Knolo Roam sind, und lässt ihn Knolo Roams Dokumentation und die jedes Plugins lesen.",
		},
		"knolo.environments": {
			title: "Rechner",
			description:
				"Die Rechnerschnittstelle, Dieses Gerät und die Rechnerregel, die Rechnerverbindungen und HTTP-Anfragen von einem Rechner aus.",
		},
		"knolo.files": {
			title: "Dateien",
			description:
				"Die Dateien eines Rechners aus einer Sitzung: Durchsuchen, Vorschauen, Herunter- und Hochladen sowie die Anhänge des Eingabefelds.",
		},
		"knolo.harness": {
			title: "Agenten-Laufzeit",
			description:
				"Die Laufzeit des Agenten im Worker einer Sitzung: die Werkzeuge und Teile der Arten sowie die Werkzeuge der Agenten für Dinge.",
		},
		"knolo.home": {
			title: "Startseite",
			description:
				"Die Startseiten-App: die Einführung in Knolo Roam, der erste Start eines neuen Knolo (ein Modellanbieter, gewählt neben den Dingen in Global) und die Startseite danach (Apps, die Dinge in Global, Modelle).",
		},
		"knolo.host-bridge": {
			title: "Desktop-App-Brücke",
			description: "Die Seite des Kanals zu den Desktop-Apps und der Radius-Shell.",
		},
		"knolo.html-widgets": {
			title: "HTML-Widgets",
			description:
				"HTML-Widgets, die die Agenten schreiben, mit allen Versionen aufbewahrt und jeweils in einem eigenen abgeschotteten Rahmen angezeigt.",
		},
		"knolo.layout": {
			title: "Bereichsanordnung",
			description: "Das Raster der Bereiche einer Seite: Teilungen, Chips und das Verschieben von Bereichen.",
		},
		"knolo.markdown-documents": {
			title: "Markdown-Dokumente",
			description:
				"Markdown-Dokumente, die Agenten und Personen schreiben, mit allen Versionen aufbewahrt, mit Kommentaren, die an den Agenten der Sitzung gehen.",
		},
		"knolo.mcp": {
			title: "MCP-Server",
			description:
				"Model-Context-Protocol-Server, mit denen Knolo sich verbindet, ihre Anmeldungen und Werkzeuge sowie die Server der mcp.json-Dateien.",
		},
		"knolo.mentions": {
			title: "Erwähnungen",
			description:
				"Erwähnungen im Eingabefeld: @ Personen, Agenten und andere Erwähnungsarten, für den Agenten beim Senden aufgelöst.",
		},
		"knolo.model-tools": {
			title: "Modellwerkzeuge",
			description:
				"Die Werkzeuge der Agenten zum Erzeugen von Bildern und zum Klassifizieren, über die Modelle, die ihre Modellanbieter anbieten.",
		},
		"knolo.onboarding": {
			title: "Bau dein Knolo",
			description:
				"Eine Tour durch dein echtes Knolo für seine Eigentümer: die Dinge in Global, eine Sitzung und ihr Agent, was er erstellt, und dein Knolo auf deinem Handy. „Tour starten“ öffnet sie von der Startseite oder aus einer neuen Sitzung in Programmieren.",
		},
		"knolo.ports": {
			title: "Portweiterleitungen",
			description:
				"Portweiterleitungen: ein Programm an einem Port eines Rechners, erreichbar unter einer eigenen Adresse, privat oder öffentlich.",
		},
		"knolo.preferences": {
			title: "Präferenzen",
			description:
				"Versionierte persönliche Werte, ihre Bedienelemente und die Abschnitte, die Plugins den Einstellungen einer Person hinzufügen.",
		},
		"knolo.prompt": {
			title: "Prompt",
			description:
				"Was in den Prompt der Agenten kommt: Anweisungen, AGENTS.md-Dateien, Skills und Prompt-Vorlagen.",
		},
		"knolo.providers": {
			title: "Modellanbieter",
			description: "Die Modellanbieter-Schnittstelle und ihre Arten und woher eine Anmeldung kommt.",
		},
		"knolo.public-address": {
			title: "Öffentliche Adresse",
			description:
				"Die Hostnamen, unter denen dieses Knolo außer localhost antwortet, etwa der, den ein Reverse Proxy oder Tunnel an dieses Knolo weiterleitet.",
		},
		"knolo.radius": {
			title: "Radius",
			description:
				"Die Anmeldung des Knolo bei Radius: seine Modelle, sein MCP-Server, seine Rechner und der Fernzugriff über Radius.",
		},
		"knolo.runner": {
			title: "Sitzungs-Runner",
			description: "Führt den Worker jeder Sitzung als eigenen Prozess aus.",
		},
		"knolo.search": {
			title: "Sitzungssuche",
			description:
				"Suche in den Unterhaltungen der Sitzungen, über einen Index, der neben den Daten des Knolo liegt.",
		},
		"knolo.secrets": {
			title: "Zugangsdaten",
			description:
				"Verschlüsselte Werte, Wiederherstellungsschlüssel und der Wechsel zwischen Dateitresor, macOS-Schlüsselbund und Plugin-Tresoren.",
		},
		"knolo.sessions": { title: "Sitzungen", description: "Die Arbeitsbereichsart Sitzung und ihr Agent." },
		"knolo.shell-env": {
			title: "Shell-Umgebung",
			description:
				"Die Umgebung der Login-Shell auf dem Rechner des Servers, verfolgt, wenn sich ihre Startdateien ändern.",
		},
		"knolo.sign-in": {
			title: "Anmeldung",
			description: "Anmeldungen per Token, der Link des Eigentümers und die Einladungsseite.",
		},
		"knolo.ssh": {
			title: "SSH-Hosts",
			description: "SSH-Hosts als Rechner: ihre Verbindungen, Schlüssel und die SSH-Aliase der Eigentümer.",
		},
		"knolo.subagents": {
			title: "Subagenten",
			description:
				"Subagenten, die der Agent einer Sitzung startet, ihre Karten in der Unterhaltung und der Wechsel zu einem.",
		},
		"knolo.git": {
			title: "Git",
			description:
				"Git-Repositorys für Reviews der Versionsverwaltung: die Commits eines Branches, seit er den Standard-Branch verlassen hat, die nicht committeten Änderungen und ihre Diffs.",
		},
		"knolo.terminals": {
			title: "Terminals",
			description:
				"Die Terminals einer Sitzung, vom Daemon des Rechners am Laufen gehalten, mit den Terminal-Werkzeugen der Agenten.",
		},
		"knolo.things": {
			title: "Arbeitsbereiche",
			description:
				"Die Seiten der Dinge-Schicht: Einstellungen, Teilen, die Dialoge zum Hinzufügen, Einladen, Verwalten und Verschieben, Personen und Gruppen.",
		},
		"knolo.tools": {
			title: "Coding-Werkzeuge",
			description: "Die Coding-Werkzeuge read, write, edit und bash sowie ihre Karten in der Unterhaltung.",
		},
		"knolo.transcript": {
			title: "Unterhaltung",
			description:
				"Die Unterhaltung und das Eingabefeld, mit seinen Schaltflächen, Vervollständigungen und Anhängen.",
		},
		"knolo.vcs": {
			title: "Versionsverwaltung",
			description:
				"Die Änderungen einer Sitzung als Review: der Stapel vom Basis-Branch bis zur Arbeitskopie, Diffs und Kommentare zwischen Personen und dem Agenten. Backends (Git) kommen aus anderen Plugins.",
		},
		"knolo.translations": {
			title: "Übersetzungen",
			description: "Die Texte der eingebauten Plugins in anderen Sprachen als Englisch.",
		},
	},
};

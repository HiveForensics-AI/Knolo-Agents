export function KnoloLogo({ compact = false }: { compact?: boolean }) {
	return (
		<svg className={`knolo-logo ${compact ? "compact" : ""}`} viewBox="0 0 4 4" role="img" aria-label="Knolo">
			<title>Knolo</title>
			<rect className="knolo-logo-coral" width="3" height="1" />
			<rect className="knolo-logo-coral" x="2" y="1" width="1" height="1" />
			<rect className="knolo-logo-blue" y="1" width="1" height="3" />
			<rect className="knolo-logo-blue" x="1" y="2" width="1" height="1" />
			<rect className="knolo-logo-yellow" x="3" y="2" width="1" height="2" />
		</svg>
	);
}

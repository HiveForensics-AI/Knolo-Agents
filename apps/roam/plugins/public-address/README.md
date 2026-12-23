# Public address

The host names this Knolo answers on besides localhost. Knolo's HTTP server refuses a request whose `Host` is neither a
loopback name nor a name a plugin allows (a guard against DNS rebinding), so a Knolo behind a reverse proxy or a tunnel
(Caddy, nginx, a Cloudflare tunnel) needs the name the proxy forwards with (`p4.example.com`).

The plugin seeds one **Public address** at Knolo. Its Settings list the host names: everyone at Viewer reads them, an
Admin of Knolo adds, changes and removes them (a person in Settings, an agent with `knolo__public_address__address__configure`;
a session's own agents only read them, `__config`). A change applies from the next request on. Changing or removing
the name the page is open on asks first: the page stops working. It says nothing about TLS, DNS or the forwarding:
those are the proxy's.

The first host name is the Knolo's public address (`PublicAddresses`' `host` address, as https): invite links and copied
addresses (Copy link) open there, also from a page on localhost, unless a relay's address ranks first (Radius's,
while remote access is on). A device link never goes through the relay (it couldn't sign anyone in there): it opens
at the host name.

Under the host names, **Sign in from another device** offers the sign-in plugin's **Sign in another device** to
everyone who sees the Settings: a one-time link that signs one more browser in as the person asking, at the first
host name here (as https) unless the page is open on one of them; with none, at the page's own address
(`plugins/sign-in/README.md`).

Where a link would work only on this device (an invite link, or Sign in another device, on a Knolo with no host name),
whoever may change the host names sees why a host name helps and **Add a host name**, opening these Settings
(`PublicAddressParts`).

## License

Apache-2.0. See the repository [LICENSE](https://github.com/HiveForensics-AI/Knolo-Agents/blob/main/LICENSE).

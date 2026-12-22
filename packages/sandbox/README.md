# @knolo/sandbox

Micro-VM sandbox for Knolo. It runs untrusted code with a controlled filesystem and network. Knolo p2 packs this package into its sandbox launcher, and the Knolo Agent sandbox extension depends on it. It is private and is not published.

Builtin image and helper registries live in `registries/`. Helper archives live in `images/`. Guest images are downloaded on first use from the release assets named by the image registry.

## License

Apache-2.0. See [LICENSE](LICENSE).

# Biome starts for each write

rulebook copies the pending text into a temporary folder, with the Biome configs, plugins, ignore files, and `package.json` files that apply to it, and starts the project's own `biome check` there. Every folder that uses one Biome version shares one Biome language server on the computer, and that server misses findings once a second folder opens in it. A start answers 152 of 152 files of a large project with the findings of a whole check, in 67 ms at the median, and leaves no process running, as Decision 0009 asks.

An import loop through the written file holds only files its imports reach. So rulebook follows them, and only when they lead back to the file does it copy those files too and start Biome a second time, whose `noImportCycles` answers. A write that closes no loop pays for no second start.

Rejected: Biome's language server, which misses findings and stays running; Biome built into rulebook as a library, which brings a second version beside the project's own; and Biome over the whole project on a write, which took 341 to 926 ms. So the other rules of Biome's project domain, such as `noUnresolvedImports`, run in `rulebook check` and on a commit.

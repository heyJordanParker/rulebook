class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.11.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.11.0/rulebook-darwin-arm64"
      sha256 "a84ae42d9e5fde48d386b1ba094340b5834b08bad3d20b09d2206adc42137844"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.11.0/rulebook-darwin-x64"
      sha256 "4acc6e9abf24d583658d1a21a91cab7fab966c727e7888bd79f15f056723e8ba"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.11.0/rulebook-linux-arm64"
      sha256 "d7f56d4386e8e297e72dea335bb3cd4f6e3e13451e76adf7b628f74947f6c34e"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.11.0/rulebook-linux-x64"
      sha256 "333c7e2cdf8e317dda920420eea9be9d4b2d6182f6ba3a1adf8dc94a67b45520"
    end
  end

  def install
    bin.install Dir["rulebook-*"].fetch(0) => "rulebook"
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/rulebook --version")
    system "git", "init", "--quiet"
    (testpath/"rulebook.config.ts").write "export default { plugins: { app: './rules' } }\n"
    (testpath/"rules/block-git-stash.yml").write "description: Don't stash.\nfiles: ['@command']\ncommand: git stash\n"
    assert_match "app/block-git-stash", shell_output("#{bin}/rulebook check --command 'git stash'", 1)
  end
end

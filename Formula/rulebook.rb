class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.5"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.5/rulebook-darwin-arm64"
      sha256 "fe7ac851b96ce72fd1b7bb27ba63483644dfd9d036c548a72da44df92e02a63c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.5/rulebook-darwin-x64"
      sha256 "e3c33ec89f33fc218ef22fda27d5662ebf9fd0a0bc30b6c8053306cf656233df"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.5/rulebook-linux-arm64"
      sha256 "086ed646b876225802db50e6d796231502557bb8376ab29733c1e157e15c1e05"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.5/rulebook-linux-x64"
      sha256 "a07ce91d530f0b0d9fe572a2e8e7a4b32359d59b20ea31d25ea92afd8b70afa2"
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

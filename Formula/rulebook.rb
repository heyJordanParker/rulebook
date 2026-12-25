class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.4"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.4/rulebook-darwin-arm64"
    sha256 "c4b22ff2898c1b25334268de522ca2eafe8200da934575281e832b899e8d6451"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.4/rulebook-linux-arm64"
      sha256 "aa0bbd97c5ef3e8fcb6f336c1f3e1994e526cd3a5d9918652154d2b8cc2350de"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.4/rulebook-linux-x64"
      sha256 "7dcb5f1bf2489c49dbea34ebb74b51956d0c33414b297ba2ef558fc6b386b45e"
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

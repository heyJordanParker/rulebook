class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.20.0"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.20.0/rulebook-darwin-arm64"
    sha256 "b8a89c71c22d5ff990b9c62836105fe17e9140c3b63a16f733af6f5230cc77e7"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.20.0/rulebook-linux-arm64"
      sha256 "8f745ce131f8eeabb0ad62c113a8d009a601442b704219ae57fc434f6486cc8e"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.20.0/rulebook-linux-x64"
      sha256 "051fddc53002c6686a45be993fe2090ab2f18f00cab723f3a16fbd9fdf61b11f"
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

class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.21.0"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.0/rulebook-darwin-arm64"
    sha256 "df3185e7bb02fd997ab061dfc4fadd51e602702907c4558d9cc3d40a50468e0a"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.0/rulebook-linux-arm64"
      sha256 "14b7e23ecf0c4a662d91e425ba0e04e5b7a4709d85319cb25cbbdf93f455e5b7"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.21.0/rulebook-linux-x64"
      sha256 "efcf42e7f63fca58dc0d1516c7f026a8a6938d6c4250d819a957aab94c6f32dc"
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

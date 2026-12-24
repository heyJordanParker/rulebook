class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.0"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.0/rulebook-darwin-arm64"
    sha256 "f6b8e49bd8b8d8305401a25e70ae95ea9e06bc292cf278a4b74adc830ee65dd7"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.0/rulebook-linux-arm64"
      sha256 "603a3f7840a57854f2dc0e1bbeb4c0029875721d8bdccc14ef43d9cf416273ad"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.0/rulebook-linux-x64"
      sha256 "b18aa835074b4f8288df0b311fd2e3d9b68af6c9800032bd798da8c42a4f1146"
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

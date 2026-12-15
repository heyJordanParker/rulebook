class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.15.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.15.0/rulebook-darwin-arm64"
      sha256 "b6e793eddecd0f4f27f10e8dac5bd0deeb35dc2342aada05de5ee7891af6cb2f"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.15.0/rulebook-darwin-x64"
      sha256 "26f1b0b69a6ccca81b6f8444e7b92dddde806f09573a1c8680c4886d6c72810d"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.15.0/rulebook-linux-arm64"
      sha256 "9d8ca40d1f3f42aa56c753a210cb094985a39fcd7bbe78fd431bec3cead66e0b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.15.0/rulebook-linux-x64"
      sha256 "de7abcf93a8d6560a634764656b3246daf53ae7d00a26b85c3930292da1ac36d"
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

class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.16.3"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.3/rulebook-darwin-arm64"
      sha256 "e4989c4c35154f8ea5e54d31a2d9ea275144959b961db827a8e0f96f37a461aa"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.3/rulebook-darwin-x64"
      sha256 "768f987078a8be0280db4c7f5ea6e13ebf1f91b7b80cfd16eeca3119a0a4c1c2"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.3/rulebook-linux-arm64"
      sha256 "fc5ed277f8446efa3d9c5c6972d06f8dc6f63942dc935099e150b61cd08a4634"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.3/rulebook-linux-x64"
      sha256 "e968689d67909b47e31b7580513d12da7cb9082a62fcfd155045e8832b293cfd"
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

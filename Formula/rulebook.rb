class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.3"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.3/rulebook-darwin-arm64"
      sha256 "45844336228dc7b147df887aae28b2c6c3a8395fe352d20f9410143d74f23095"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.3/rulebook-darwin-x64"
      sha256 "19b05540cf8ee0b2d4f91cab4ec96d2e88f09f96c68a9ec8659aa3f46b509efa"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.3/rulebook-linux-arm64"
      sha256 "03b657c8da2844ebf8181778c2243e66d033b1d63942688493a65a4c3f311c1f"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.3/rulebook-linux-x64"
      sha256 "b8b418381577569c07fa2ae8628be4f0fd6d6e2647a8d60fa84efe7933ee6914"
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

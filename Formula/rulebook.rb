class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.0/rulebook-darwin-arm64"
      sha256 "7e025c489aa78536727e4e5b2e88fd72afe8d2a2bb5f7ba436ef298cec03d1c9"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.0/rulebook-darwin-x64"
      sha256 "70c464f4fc058e6a883431b9b9871717e5037ea8666676e8bbbdd575879b0a58"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.0/rulebook-linux-arm64"
      sha256 "5ba5d4eb5929fc462f66c23a269b55f7c4bca32b7925271cda65539c7aa6f8b3"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.0/rulebook-linux-x64"
      sha256 "4461cfea39aa7ff6e6ad3a53b48d11cb7ba90bf7722c8ac28f7555f8f3c9e4e6"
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

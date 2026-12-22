class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.18.3"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.3/rulebook-darwin-arm64"
      sha256 "8a82e7c2091cd84ebf7ec561ebc2662e98c41a96303f34c4b29e2b53b60925a9"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.3/rulebook-darwin-x64"
      sha256 "d1b1763ee4ad7c50a4e0d2735bf3d8d2a06754d454ac3a83485563729593aa90"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.3/rulebook-linux-arm64"
      sha256 "d11f21bc2ca497737d15895a715ddc2ea641265eacd9ad7202ad39ca9a767857"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.18.3/rulebook-linux-x64"
      sha256 "a706d5a5328c01117f74d9041acb77c24320f8f604ac202aceb161aedf6cd5de"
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

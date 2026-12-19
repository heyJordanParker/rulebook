class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.17.0"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.0/rulebook-darwin-arm64"
      sha256 "20e19ab2e40b9f0206fbbfbf9df9a2aaf5043ef3c7484a716fc0500b3b7718e5"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.0/rulebook-darwin-x64"
      sha256 "b85480220257714753379a0f7f4a5ca1c8c4a52fab250b5a4977a116b9c0fbde"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.0/rulebook-linux-arm64"
      sha256 "584a3470af9aa83fcd09063c64742ae99a2e8bf22f6101e350a689c48b9a3571"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.17.0/rulebook-linux-x64"
      sha256 "1ff8ed16c4edd33306a115c3d13b77131823e94de226bf3ddf2c0c71e3a8925b"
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

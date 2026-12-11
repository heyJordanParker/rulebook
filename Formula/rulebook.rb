class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.1"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.1/rulebook-darwin-arm64"
      sha256 "811df0693271ccf6b9170c5694a6cb89b73c29944b3ace9144ffa70ae953667c"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.1/rulebook-darwin-x64"
      sha256 "187f865555b4446e086f87bf88dedd6bfee76913d6611dcdbb46f91b0a7db161"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.1/rulebook-linux-arm64"
      sha256 "f7a73f644af32f751e5edcbea080a58c0d5f8f2d4f1f48f512ef1bfa2f66087f"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.1/rulebook-linux-x64"
      sha256 "59314d6d8530b6fb399db983245d0e498dff61e81ec19fec54143bdc599fb017"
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

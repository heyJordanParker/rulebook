class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.16.2"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.2/rulebook-darwin-arm64"
      sha256 "781b75590d9d6a2f98a470aad04c8e256e70c2fda0949bf2af757b4923ee3248"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.2/rulebook-darwin-x64"
      sha256 "b20f122e86088308bf717191e15b93f80cd474201646681a81121dc8ffbcb082"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.2/rulebook-linux-arm64"
      sha256 "9e87cf4a4edb4661ed1f3552533f06b55dd2d6c8786c56ef4e4a11a1d93b92cc"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.16.2/rulebook-linux-x64"
      sha256 "04aa119783eca5d1da4f27a5b7e1d96a493fea67bb121ec586b6bf18dd03c19d"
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

class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.19.5"
  license "MIT"

  on_macos do
    depends_on arch: :arm64
    url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.5/rulebook-darwin-arm64"
    sha256 "5124658922efa0bb7c272ee9c99d31a016f07b27f26408afd6bdea114d479024"
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.5/rulebook-linux-arm64"
      sha256 "f97bdd83552fd6a079721b8e851d9f321dfaff9ec091c390a206de4a2dd09311"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.19.5/rulebook-linux-x64"
      sha256 "9d67d8fd27753482b95d9022e77ac04181a9882cb560bfb78bc83c4aa2b785b9"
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

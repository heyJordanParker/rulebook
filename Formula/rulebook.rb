class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.14.2"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.2/rulebook-darwin-arm64"
      sha256 "9d13a9ecbc5a43fdf507d684471ba318fe00bd383450398042f899985d42bbf7"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.2/rulebook-darwin-x64"
      sha256 "f115eea82c7e57d92eef046f121f7343d4c91076b41ea9874285a32d572c2506"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.2/rulebook-linux-arm64"
      sha256 "2b39e04d8fde169c02b6932d698b7412eef2abe7941eddd285527687636781fc"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.14.2/rulebook-linux-x64"
      sha256 "321590f7ef90d6ce27c5c9e941504545205c42d82e7a7699ac55242c446638b5"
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

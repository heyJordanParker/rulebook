class Rulebook < Formula
  desc "Checks every file, agent reply, shell command, and tool call against your rules"
  homepage "https://github.com/heyJordanParker/rulebook"
  version "0.13.4"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.4/rulebook-darwin-arm64"
      sha256 "998dd6d4496637292b243ea4316b1c72e5ba5ea8142089dfbe1dc00d48121ff1"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.4/rulebook-darwin-x64"
      sha256 "f075db96dfa2ec981f5717d0f5968568bce3589801317fe96ae617f8363f8c30"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.4/rulebook-linux-arm64"
      sha256 "420436da32804c9a2a14c593aca3859d267d8355e3193b24fded9469f8b1794b"
    end
    on_intel do
      url "https://github.com/heyJordanParker/rulebook/releases/download/v0.13.4/rulebook-linux-x64"
      sha256 "fbe0f18e8f3a5155264fdad1691c59256993301acab8198cab7dec4d1cfb6d54"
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

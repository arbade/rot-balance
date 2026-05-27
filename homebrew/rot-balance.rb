class RotBalance < Formula
  desc "AI-driven workflow orchestration with transactional safety — multi-model, multi-SaaS, zero-knowledge security"
  homepage "https://github.com/arbade/rot-balance"
  url "https://registry.npmjs.org/rot-balance/-/rot-balance-VERSION.tgz"
  sha256 "SHA256_PLACEHOLDER"
  license "MIT"

  depends_on "node@22"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink Dir["#{libexec}/bin/*"]
  end

  test do
    assert_match "rot-balance", shell_output("#{bin}/rot-balance --version")
  end
end

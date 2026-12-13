Pod::Spec.new do |s|
  s.name           = 'KolodaSecrets'
  s.version        = '0.0.1'
  s.summary        = "The phone's secret vault over the iOS Keychain"
  s.license        = 'MIT'
  s.author         = 'Stepan Ogorodnikov'
  s.homepage       = 'https://github.com/stevl-dev/koloda'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/stevl-dev/koloda.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # WHY: the vault implements `SecretVault` from the Swift bindings in `generated/`, which call into `koloda-mobile`'s
  # library through the C headers and module maps in the `MobileNative` pod's xcframework.
  s.dependency 'MobileNative'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

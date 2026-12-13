Pod::Spec.new do |s|
  s.name           = 'KolodaBackup'
  s.version        = '0.0.1'
  s.summary        = "Keeps the phone's library out of iOS backups"
  s.license        = 'MIT'
  s.author         = 'Stepan Ogorodnikov'
  s.homepage       = 'https://github.com/stevl-dev/koloda'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/stevl-dev/koloda.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

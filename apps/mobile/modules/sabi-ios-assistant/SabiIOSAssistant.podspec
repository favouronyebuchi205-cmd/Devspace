Pod::Spec.new do |s|
  s.name           = 'SabiIOSAssistant'
  s.version        = '1.0.0'
  s.summary        = 'SABI AI Siri and App Intents integration'
  s.description    = 'Provides a Siri App Intent and App Shortcut for opening SABI AI.'
  s.license        = { :type => 'MIT' }
  s.author         = 'SABI AI'
  s.homepage       = 'https://github.com/favouronyebuchi205-cmd/Devspace'
  s.source         = { :git => 'https://github.com/favouronyebuchi205-cmd/Devspace.git', :tag => s.version.to_s }
  s.platform       = :ios, '15.1'
  s.swift_version  = '5.9'
  s.source_files   = 'ios/**/*.{h,m,mm,swift}'
  s.weak_frameworks = 'AppIntents'
  s.dependency 'ExpoModulesCore'
end

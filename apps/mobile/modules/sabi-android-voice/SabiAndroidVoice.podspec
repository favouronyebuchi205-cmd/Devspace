Pod::Spec.new do |s|
  s.name = 'SabiAndroidVoice'
  s.version = '1.0.0'
  s.summary = 'SABI AI Android opt-in voice wake service'
  s.description = 'Android foreground microphone service for opt-in wake phrase detection.'
  s.license = { :type => 'MIT' }
  s.author = 'SABI AI'
  s.homepage = 'https://github.com/favouronyebuchi205-cmd/Devspace'
  s.source = { :git => 'https://github.com/favouronyebuchi205-cmd/Devspace.git', :tag => s.version.to_s }
  s.platform = :ios, '15.1'
  s.swift_version = '5.9'
  s.source_files = 'ios/**/*.{h,m,mm,swift}'
  s.dependency 'ExpoModulesCore'
end

Pod::Spec.new do |s|
  s.name           = 'TikTokAppEvents'
  s.version        = '1.0.0'
  s.summary        = 'TikTok app events (install, launch, trial and purchase) for ad measurement.'
  s.description    = 'Starts TikTok\'s Business SDK when the app decides to, for install and purchase measurement.'
  s.author         = 'RiceCal'
  s.homepage       = 'https://ricecal.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # TikTok's open-source App Events SDK (MIT), built from source by CocoaPods.
  s.dependency 'TikTokBusinessSDK', '~> 1.7.2'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

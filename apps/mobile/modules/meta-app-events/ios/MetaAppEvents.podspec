Pod::Spec.new do |s|
  s.name           = 'MetaAppEvents'
  s.version        = '1.0.0'
  s.summary        = 'Meta app events (install and app launch) for ad measurement, core SDK only.'
  s.description    = 'Starts Meta\'s core SDK when the app decides to, for install measurement.'
  s.author         = 'RiceCal'
  s.homepage       = 'https://ricecal.app'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Core only: app events, SKAdNetwork and AEM. No Login, Share or Gaming kits.
  s.dependency 'FBSDKCoreKit', '~> 19.0'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

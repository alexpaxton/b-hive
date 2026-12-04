import postcssGlobalData from '@csstools/postcss-global-data';
import postcssPresetEnv from 'postcss-preset-env';

export default {
  plugins: [
    // Makes @custom-media in media.css visible to every CSS file.
    postcssGlobalData({ files: ['src/styles/media.css'] }),
    postcssPresetEnv({
      stage: 2,
      browsers: 'iOS >= 18',
      features: { 'custom-media-queries': true },
    }),
  ],
};

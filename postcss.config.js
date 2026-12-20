import postcssGlobalData from '@csstools/postcss-global-data';
import postcssCustomMedia from 'postcss-custom-media';
import { hoverByInput } from './tools/postcss-hover-by-input.mjs';

export default {
	plugins: [
		postcssGlobalData({ files: ['src/lib/styles/media.css'] }),
		postcssCustomMedia(),
		hoverByInput(),
	],
};

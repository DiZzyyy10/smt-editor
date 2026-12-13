/**
 * converter for Utils
 */

const SmT_Utils_Converter = {
    register: function (converter) {

	// .to_i(16)
        converter.registerOnSend(['string', 'block', 'variable'], 'to_i', 1, params => {
	    const {receiver} = params;

            const block = converter.createBlock('unifiedapi_num16', 'value');
            converter.addTextInput(block, 'NUM', receiver, '77');
            return block;
        });

	// .to_s
        converter.registerOnSend(['string', 'block', 'variable'], 'to_s', 0, params => {
	    const {receiver} = params;

            const block = converter.createBlock('unifiedapi_tools', 'value');
	    converter.addTextInput(block, 'STR', receiver, '77');
            converter.addField(block, "TOOL", 'to_s');
            return block;
        });


	// .to_s(16)
        converter.registerOnSend(['string', 'block', 'variable'], 'to_s', 1, params => {
	    const {receiver} = params;

            const block = converter.createBlock('unifiedapi_tools', 'value');
	    converter.addTextInput(block, 'STR', receiver, '77');
            converter.addField(block, "TOOL", 'to_s(16)');
            return block;
        });
	
	// .ord
        converter.registerOnSend(['string', 'block', 'variable'], 'ord', 0, params => {
	    const {receiver} = params;

            const block = converter.createBlock('unifiedapi_tools', 'value');
            converter.addTextInput(block, 'STR', receiver, 'A');
	    converter.addField(block, "TOOL", 'ord');
            return block;
        });

	// .bytes
        converter.registerOnSend(['string', 'block', 'variable'], 'bytes', 0, params => {
	    const {receiver} = params;

            const block = converter.createBlock('unifiedapi_tools', 'value');
            converter.addTextInput(block, 'STR', receiver, '77');
	    converter.addField(block, "TOOL", 'bytes');
            return block;
        });

	// .split
        converter.registerOnSend(['string', 'block', 'variable'], 'split', 1, params => {
	    const {receiver} = params;

            const block = converter.createBlock('unifiedapi_tools', 'value');
            converter.addTextInput(block, 'STR', receiver, ',');
	    converter.addField(block, "TOOL", 'split(",")');
            return block;
        });

        // sprintf("%02d:%02d", a, b): a format and up to four values. Each value keeps what it is, so it prints back
        // the same: a number gets a number field, a string a text field, a symbol Smalruby's symbol block, a variable or
        // an expression is dropped in. Unused slots and the slots under a dropped block take text, like the palette's.
        // Another literal (nil, an array) has no field and is refused.
        const putSprintfValue = (block, name, arg, node) => {
            if (typeof arg === 'undefined' || arg === null) {
                converter.addTextInput(block, name, '', '');
            } else if (!arg._isPrimitive) {
                converter.addTextInput(block, name, arg, '');
            } else if (arg.type === 'int' || arg.type === 'float') {
                converter.addNumberInput(block, name, 'math_number', arg, '');
            } else if (arg.type === 'str') {
                converter.addTextInput(block, name, String(arg.value), '');
            } else if (arg.type === 'sym') {
                converter.addTextInput(block, name, converter._symbolToBlock(arg.value, arg.node), '');
            } else {
                throw new Error(`"${converter._getSource(node)}": a ${arg.type} cannot be a value of the sprintf block`);
            }
        };
        [1, 2, 3, 4, 5].forEach(count => {
            converter.registerOnSend('self', 'sprintf', count, params => {
                const {args, node} = params;
                const format = args[0];
                if (format && format._isPrimitive && format.type !== 'str') return null;
                // a value that is written but converted to nothing has no block: refuse it rather than drop it
                if (args.some(arg => typeof arg === 'undefined' || arg === null)) {
                    throw new Error(`"${converter._getSource(node)}": a value of sprintf cannot be converted`);
                }
                const block = converter.createBlock('unifiedapi_sprintf', 'value', node);
                converter.addTextInput(block, 'FORMAT', format && format._isPrimitive ? String(format.value) : format,
                    '%02d');
                ['A1', 'A2', 'A3', 'A4'].forEach((name, index) => putSprintfValue(block, name, args[index + 1], node));
                return block;
            });
        });
        [6, 7, 8, 9, 10].forEach(count => {
            converter.registerOnSend('self', 'sprintf', count, () => {
                throw new Error('The sprintf block takes a format and up to four values');
            });
        });

	// .size
        converter.registerOnSend(['string', 'block', 'variable'], 'size', 0, params => {
	    const {receiver} = params;
	    
            const block = converter.createBlock('unifiedapi_tools', 'value');
            converter.addTextInput(block, 'STR', receiver, '77');
	    converter.addField(block, "TOOL", 'size');
            return block;
        });

    },
};

export default SmT_Utils_Converter;


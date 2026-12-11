import bindAll from 'lodash.bindall';
import PropTypes from 'prop-types';
import React from 'react';
import {injectIntl} from 'react-intl';
import intlShape from '../lib/intlShape.js';
import {connect} from 'react-redux';
import {projectTitleInitialState} from '../reducers/project-title';
import {showStandardAlert} from '../reducers/alerts';
import {buildMultitaskFiles} from '../lib/multitask-export/build-task-files';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import VM from '@smalruby/scratch-vm';

class RubyUploader extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, ['uploadProject']);
    }

    // vm.greenFlag() は呼ばず、Ruby タブの未反映編集を先に apply() で blocks へ反映してから split する（しないと古いスクリプトが送信される）。
    async uploadProject () {
        const converter = await this.props.targetCodeToBlocks(this.props.intl);
        if (!converter.result) {
            return;
        }
        return converter.apply()
            .then(() => this.compileAndFlash())
            .catch(error => {
                // apply() 失敗時は blocks がロールバックされる（issue #710）
                // eslint-disable-next-line no-console
                console.error('[RubyUploader] Ruby to blocks apply error:', error);
            });
    }

    compileAndFlash () {
        const idToTarget = {};
        this.props.vm.runtime.targets.forEach(target => {
            idToTarget[target.id] = target;
        });
        const targets = [idToTarget[this.props.stage.id]];
        for (const id in this.props.sprites) {
            const sprite = this.props.sprites[id];
            targets[sprite.order + 1] = idToTarget[id];
        }
        const options = {
            // ESP32/mruby-c ファームウェアは when_flag_clicked のみ対応のため、表示設定に関わらず version は '2' 固定。
            version: '2',
            requires: [],
            withSpriteNew: false
        };

        // sprite ごとに独立した Task ファイルへ分割し、共有変数を $ グローバルへ昇格する（mruby/c は Task 間で @ 変数を共有しないため）。
        const stageTarget = targets[0];
        const masterSpriteTarget = targets[1];
        const {files, conflicts} = buildMultitaskFiles(masterSpriteTarget, stageTarget, options);

        if (conflicts.length > 0) {
            this.props.onShowAlert('multitaskConflict');
            return Promise.resolve();
        }

        // 行頭の「# 」を除去してエンコード。バイト列を一括で fromCharCode すると引数上限で RangeError になるため chunk 単位で処理する。
        const encodeFile = code => {
            const bytes = new TextEncoder().encode(code.replace(/^# ?/gm, ''));
            const chunkSize = 0x8000;
            let binary = '';
            for (let i = 0; i < bytes.length; i += chunkSize) {
                binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
            }
            return btoa(binary);
        };

        // 'init.rb' が 'task_01.rb' 等より辞書順で先に来る (i < t)
        const orderedFileNames = Object.keys(files).sort();
        const codeArray = orderedFileNames.map(name => encodeFile(files[name]));

        const CompileServerURI = 'https://mrubyc.gfd-dennou.org/compile/code';
        const res = fetch(CompileServerURI, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                code: codeArray
            })
        }).then(r => {
            if (!r.ok) {
                throw new Error(`Compile server returned ${r.status} ${r.statusText}`);
            }
            return r.json();
        })
            .then(j => {
                window.open(`https://kaniwriter.poporon.org/?id=${j.id}`, '_blank', 'noopener');
            })
            .catch(r => {
            // eslint-disable-next-line no-console
                console.error(r);
            });
        return res;
    }

    render () {
        const {children} = this.props;
        return children(
            this.props.className,
            this.downloadProject,
            this.uploadProject
        );
    }
}

const getProjectFilename = (curTitle, defaultTitle) => {
    let filenameTitle = curTitle;
    if (!filenameTitle || filenameTitle.length === 0) {
        filenameTitle = defaultTitle;
    }
    return `${filenameTitle.substring(0, 100)}.rb`;
};

RubyUploader.propTypes = {
    children: PropTypes.func,
    className: PropTypes.string,
    intl: intlShape.isRequired,
    onShowAlert: PropTypes.func,
    sprites: PropTypes.objectOf(
        PropTypes.shape({
            id: PropTypes.string.isRequired,
            order: PropTypes.number.isRequired
        })
    ),
    stage: PropTypes.shape({
        id: PropTypes.string
    }),
    targetCodeToBlocks: PropTypes.func,
    vm: PropTypes.instanceOf(VM)
};
RubyUploader.defaultProps = {
    className: ''
};

const mapStateToProps = state => ({
    projectFilename: getProjectFilename(
        state.scratchGui.projectTitle,
        projectTitleInitialState
    ),
    sprites: state.scratchGui.targets.sprites,
    stage: state.scratchGui.targets.stage,
    vm: state.scratchGui.vm
});

const mapDispatchToProps = dispatch => ({
    onShowAlert: alertId => dispatch(showStandardAlert(alertId))
});

export default RubyToBlocksConverterHOC(injectIntl(connect(
    mapStateToProps,
    mapDispatchToProps
)(RubyUploader)));

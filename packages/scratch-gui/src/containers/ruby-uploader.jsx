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

    // 緑旗クリックはこのまま compile+flash に直行する (vanilla Scratch の
    // vm.greenFlag() は呼ばない) ため、Ruby タブで編集してタブを切り替えて
    // いない未反映の変更をここで先に blocks へ反映してから split する。
    // 反映せずに進むと、split 対象の spriteTarget.blocks が編集前の
    // 古いスクリプトのままになり、エディタの内容が送信されない。
    async uploadProject () {
        const converter = await this.props.targetCodeToBlocks(this.props.intl);
        if (!converter.result) {
            return;
        }
        return converter.apply()
            .then(() => this.compileAndFlash())
            .catch(error => {
                // apply() failed and rolled the target's blocks back (issue #710);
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
            // The ESP32/mruby-c firmware only defines when_flag_clicked
            // (see ruby/smalruby3/lib/smalruby3/dsl.rb) -- version 1's
            // `self.when(:flag_clicked)` is display-only legacy syntax and
            // is not a real method on this firmware, regardless of the
            // editor's own Ruby-version display setting.
            version: '2',
            requires: [],
            withSpriteNew: false
        };

        // sprite ごとに独立した Task ファイルへ分割し、複数スクリプトで共有される
        // 変数を $ グローバルへ昇格・重複排除する (mruby/c は Task 間で @ 変数を共有しないため)
        const stageTarget = targets[0];
        const masterSpriteTarget = targets[1];
        const {files, conflicts} = buildMultitaskFiles(masterSpriteTarget, stageTarget, options);

        if (conflicts.length > 0) {
            this.props.onShowAlert('multitaskConflict');
            return Promise.resolve();
        }

        // 各行の先頭にある「# 」(シャープと半角スペース) または 「#」(シャープのみ) を削除して
        // からエンコード。String.fromCharCode.apply(null, bytes) はエンジンごとの引数上限
        // (V8 は約 65536) を超えると RangeError になるため、chunk 単位で処理する。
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

        // 送信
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
    // never used
    // onSaveFinished: PropTypes.func,
    // projectFilename: PropTypes.string,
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

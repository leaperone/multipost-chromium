import * as core from '@actions/core';
import * as io from '@actions/io';
import * as exec from '@actions/exec';
import { DefaultArtifactClient } from '@actions/artifact';
import * as glob from '@actions/glob';

const platformDir = 'C:\\mpc\\platforms\\windows';

async function run() {
    process.on('SIGINT', function() {
    })
    const finished = core.getBooleanInput('finished', {required: true});
    const from_artifact = core.getBooleanInput('from_artifact', {required: true});
    console.log(`finished: ${finished}, artifact: ${from_artifact}`);
    if (finished) {
        core.setOutput('finished', true);
        return;
    }

    const artifact = new DefaultArtifactClient();
    const artifactName = 'build-artifact-windows-x64';

    if (from_artifact) {
        const artifactInfo = await artifact.getArtifact(artifactName);
        await artifact.downloadArtifact(artifactInfo.artifact.id, {path: platformDir + '\\build'});
        await exec.exec('7z', ['x', platformDir + '\\build\\artifacts.zip',
            '-o' + platformDir + '\\build', '-y']);
        await io.rmRF(platformDir + '\\build\\artifacts.zip');
    }

    const args = ['build.py', '--ci', '-j', '2']
    await exec.exec('python', ['-m', 'pip', 'install', 'httplib2==0.22.0'], {
        cwd: platformDir,
        ignoreReturnCode: true
    });
    const retCode = await exec.exec('python', args, {
        cwd: platformDir,
        ignoreReturnCode: true
    });
    if (retCode === 0) {
        core.setOutput('finished', true);
        const globber = await glob.create(platformDir + '\\build\\multipost-chromium-*',
            {matchDirectories: false});
        const packageList = await globber.glob();
        if (packageList.length !== 2) {
            throw new Error('Expected a portable ZIP and installer');
        }
        const finalArtifactName = 'multipost-chromium-windows-x64';
        for (let i = 0; i < 5; ++i) {
            try {
                await artifact.deleteArtifact(finalArtifactName);
            } catch (e) {
                // ignored
            }
            try {
                await artifact.uploadArtifact(finalArtifactName, packageList,
                    platformDir + '\\build', {retentionDays: 4, compressionLevel: 0});
                break;
            } catch (e) {
                if (i === 4) throw e;
                console.error(`Upload artifact failed: ${e}`);
                // Wait 10 seconds between the attempts
                await new Promise(r => setTimeout(r, 10000));
            }
        }
    } else if (retCode === 124) {
        await new Promise(r => setTimeout(r, 5000));
        await exec.exec('7z', ['a', '-tzip', platformDir + '\\artifacts.zip',
            platformDir + '\\build\\src', '-mx=3', '-mtc=on'], {ignoreReturnCode: true});
        for (let i = 0; i < 5; ++i) {
            try {
                await artifact.deleteArtifact(artifactName);
            } catch (e) {
                // ignored
            }
            try {
                await artifact.uploadArtifact(artifactName, [platformDir + '\\artifacts.zip'],
                    platformDir, {retentionDays: 4, compressionLevel: 0});
                break;
            } catch (e) {
                if (i === 4) throw e;
                console.error(`Upload artifact failed: ${e}`);
                // Wait 10 seconds between the attempts
                await new Promise(r => setTimeout(r, 10000));
            }
        }
        core.setOutput('finished', false);
    } else {
        throw new Error(`Windows build failed with exit code ${retCode}`);
    }
}

run().catch(err => core.setFailed(err.message));
